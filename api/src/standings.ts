export interface ResultRow {
  playerId: number
  score: number
  wins: number
  dealIns: number
}

export interface PlayerStats {
  games: number // all counting games played
  counted: number // games that make up the points total
  points: number // sum of the best `keep` scores
  wins: number // across all games
  dealIns: number // across all games
}

export function summarize(rows: ResultRow[], keep: number): PlayerStats {
  const best = [...rows].sort((a, b) => b.score - a.score).slice(0, keep)
  return {
    games: rows.length,
    counted: best.length,
    points: best.reduce((sum, r) => sum + r.score, 0),
    wins: rows.reduce((sum, r) => sum + r.wins, 0),
    dealIns: rows.reduce((sum, r) => sum + r.dealIns, 0),
  }
}

export interface GameRow extends ResultRow {
  gameId: number
  playedOn: string
}

export interface GameLine {
  gameId: number
  playedOn: string
  score: number
  wins: number
  dealIns: number
  counted: boolean
}

// A player's games in date order, each marked as counted or dropped.
// The `keep` highest scores count; on a tie the earlier game is kept.
export function listGames(rows: GameRow[], keep: number): GameLine[] {
  const ranked = [...rows].sort((a, b) => b.score - a.score || a.gameId - b.gameId)
  const countedIds = new Set(ranked.slice(0, keep).map((r) => r.gameId))
  return [...rows]
    .sort((a, b) => a.playedOn.localeCompare(b.playedOn) || a.gameId - b.gameId)
    .map((r) => ({
      gameId: r.gameId,
      playedOn: r.playedOn,
      score: r.score,
      wins: r.wins,
      dealIns: r.dealIns,
      counted: countedIds.has(r.gameId),
    }))
}