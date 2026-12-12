import { Router, type RequestHandler } from 'express'
import { and, asc, count, desc, eq, inArray, ne } from 'drizzle-orm'
import { db } from './db/index.js'
import { players, games, gameResults, hands } from './db/schema.js'
import { currentSeason, gameIdsIn } from './seasonUtils.js'
import { summarize, listGames, type GameRow } from './standings.js'
import {
  gameSchema,
  computeResults,
  MAX_GAMES,
  GAMES_COUNTED,
  type GameInput,
} from '../../shared/schemas.js'

export const router = Router()

export const requireLogin: RequestHandler = (req, res, next) => {
  const id = Number(req.signedCookies.player_id)
  if (!id) return void res.status(401).json({ error: 'Pick your name first' })
  res.locals.playerId = id
  next()
}

export const requireAdmin: RequestHandler = async (req, res, next) => {
  const id = Number(req.signedCookies.player_id)
  if (!id) return void res.status(401).json({ error: 'Pick your name first' })
  const [me] = await db.select().from(players).where(eq(players.id, id))
  if (!me?.isAdmin) return void res.status(403).json({ error: 'Admins only' })
  res.locals.playerId = id
  next()
}

// If any counting player already has the maximum games this season, explain who and how to fix it
async function capProblem(
  seasonId: number,
  game: GameInput,
  excludeGameId?: number,
): Promise<string | null> {
  const counting = game.players.filter((p) => p.countsTowardStandings).map((p) => p.playerId)
  if (counting.length === 0) return null
  const rows = await db
    .select({ playerId: gameResults.playerId, n: count() })
    .from(gameResults)
    .where(
      and(
        eq(gameResults.countsTowardStandings, true),
        inArray(gameResults.playerId, counting),
        inArray(gameResults.gameId, gameIdsIn(seasonId)),
        excludeGameId ? ne(gameResults.gameId, excludeGameId) : undefined,
      ),
    )
    .groupBy(gameResults.playerId)
  const full = rows.filter((r) => r.n >= MAX_GAMES).map((r) => r.playerId)
  if (full.length === 0) return null
  const named = await db
    .select({ firstName: players.firstName })
    .from(players)
    .where(inArray(players.id, full))
  const list = named.map((p) => p.firstName).join(', ')
  return `${list} already ${full.length > 1 ? 'have' : 'has'} ${MAX_GAMES} counted games this season. Tick "friendly game" for ${full.length > 1 ? 'them' : 'that player'} to record it without counting it.`
}

// Standings are calculated from game results for one season, never stored
router.get('/standings', requireLogin, async (req, res) => {
  const requested = Number(req.query.seasonId)
  const seasonId =
    Number.isInteger(requested) && requested > 0 ? requested : (await currentSeason()).id
  const [people, results] = await Promise.all([
    db
      .select({
        id: players.id,
        firstName: players.firstName,
        tile: players.tile,
        isActive: players.isActive,
      })
      .from(players),
    db
      .select({
        playerId: gameResults.playerId,
        gameId: gameResults.gameId,
        playedOn: games.playedOn,
        score: gameResults.score,
        wins: gameResults.wins,
        dealIns: gameResults.dealIns,
      })
      .from(gameResults)
      .innerJoin(games, eq(gameResults.gameId, games.id))
      .where(
        and(
          eq(gameResults.countsTowardStandings, true),
          inArray(gameResults.gameId, gameIdsIn(seasonId)),
        ),
      ),
  ])
  const byPlayer = new Map<number, GameRow[]>()
  for (const r of results) {
    const list = byPlayer.get(r.playerId) ?? []
    list.push(r)
    byPlayer.set(r.playerId, list)
  }
  const rows = people.map((p) => {
    const mine = byPlayer.get(p.id) ?? []
    return {
      ...p,
      ...summarize(mine, GAMES_COUNTED),
      log: listGames(mine, GAMES_COUNTED),
    }
  })
  // Inactive players only appear if they played in this season
  const shown = rows.filter((r) => r.isActive || r.games > 0)
  shown.sort((a, b) => b.points - a.points || a.firstName.localeCompare(b.firstName))
  res.json(shown)
})

// Recent games of the current season
router.get('/games', requireLogin, async (_req, res) => {
  const season = await currentSeason()
  const recent = await db
    .select()
    .from(games)
    .where(eq(games.seasonId, season.id))
    .orderBy(desc(games.id))
    .limit(20)
  if (recent.length === 0) return void res.json([])
  const ids = recent.map((g) => g.id)
  const [results, handRows] = await Promise.all([
    db
      .select({
        gameId: gameResults.gameId,
        playerId: gameResults.playerId,
        firstName: players.firstName,
        seat: gameResults.seat,
        score: gameResults.score,
        countsTowardStandings: gameResults.countsTowardStandings,
      })
      .from(gameResults)
      .innerJoin(players, eq(gameResults.playerId, players.id))
      .where(inArray(gameResults.gameId, ids)),
    db.select().from(hands).where(inArray(hands.gameId, ids)).orderBy(asc(hands.handNumber)),
  ])
  res.json(
    recent.map((g) => ({
      id: g.id,
      playedOn: g.playedOn,
      enteredBy: g.enteredBy,
      results: results
        .filter((r) => r.gameId === g.id)
        .sort((a, b) => (a.seat ?? 0) - (b.seat ?? 0)),
      hands: handRows
        .filter((h) => h.gameId === g.id)
        .map((h) => ({
          handNumber: h.handNumber,
          winnerId: h.winnerId,
          discarderId: h.discarderId,
          selfDraw: h.selfDraw,
          faan: h.faan,
        })),
    })),
  )
})

router.post('/games', requireLogin, async (req, res) => {
  const parsed = gameSchema.safeParse(req.body)
  if (!parsed.success) {
    return void res.status(400).json({ error: parsed.error.issues[0].message })
  }
  const game = parsed.data
  const results = computeResults(game)
  const season = await currentSeason()
  const problem = await capProblem(season.id, game)
  if (problem) return void res.status(400).json({ error: problem })
  // One transaction: the game, its hands, and every player's result save together or not at all
  const created = await db.transaction(async (tx) => {
    const [g] = await tx
      .insert(games)
      .values({
        playedOn: game.playedOn,
        enteredBy: res.locals.playerId,
        seasonId: season.id,
      })
      .returning()
    await tx.insert(hands).values(
      game.hands.map((h, i) => ({
        gameId: g.id,
        handNumber: i + 1,
        winnerId: h.winnerId,
        discarderId: h.discarderId,
        selfDraw: h.selfDraw,
        faan: h.faan,
      })),
    )
    await tx.insert(gameResults).values(
      results.map((r, i) => ({
        gameId: g.id,
        playerId: r.playerId,
        seat: i + 1,
        score: r.score,
        wins: r.wins,
        dealIns: r.dealIns,
        countsTowardStandings: r.countsTowardStandings,
      })),
    )
    return g
  })
  res.status(201).json(created)
})

// Replace a game's date, players, and hands. Only the creator or an admin can do this.
router.put('/games/:id', requireLogin, async (req, res) => {
  const id = Number(req.params.id)
  const parsed = gameSchema.safeParse(req.body)
  if (!parsed.success) {
    return void res.status(400).json({ error: parsed.error.issues[0].message })
  }
  const [game] = await db.select().from(games).where(eq(games.id, id))
  if (!game) return void res.status(404).json({ error: 'Game not found' })
  const [me] = await db.select().from(players).where(eq(players.id, res.locals.playerId))
  if (game.enteredBy !== me.id && !me.isAdmin) {
    return void res.status(403).json({ error: 'Only the person who entered it can edit it' })
  }
  const problem = await capProblem(game.seasonId ?? (await currentSeason()).id, parsed.data, id)
  if (problem) return void res.status(400).json({ error: problem })
  const data = parsed.data
  const results = computeResults(data)
  await db.transaction(async (tx) => {
    await tx.update(games).set({ playedOn: data.playedOn }).where(eq(games.id, id))
    await tx.delete(hands).where(eq(hands.gameId, id))
    await tx.delete(gameResults).where(eq(gameResults.gameId, id))
    await tx.insert(hands).values(
      data.hands.map((h, i) => ({
        gameId: id,
        handNumber: i + 1,
        winnerId: h.winnerId,
        discarderId: h.discarderId,
        selfDraw: h.selfDraw,
        faan: h.faan,
      })),
    )
    await tx.insert(gameResults).values(
      results.map((r, i) => ({
        gameId: id,
        playerId: r.playerId,
        seat: i + 1,
        score: r.score,
        wins: r.wins,
        dealIns: r.dealIns,
        countsTowardStandings: r.countsTowardStandings,
      })),
    )
  })
  res.json({ ok: true })
})

// Only the person who entered a game (or an admin) can delete it
router.delete('/games/:id', requireLogin, async (req, res) => {
  const id = Number(req.params.id)
  const [game] = await db.select().from(games).where(eq(games.id, id))
  if (!game) return void res.status(404).json({ error: 'Game not found' })
  const [me] = await db.select().from(players).where(eq(players.id, res.locals.playerId))
  if (game.enteredBy !== me.id && !me.isAdmin) {
    return void res.status(403).json({ error: 'Only the person who entered it can delete it' })
  }
  await db.delete(games).where(eq(games.id, id)) // results and hands cascade-delete
  res.json({ ok: true })
})