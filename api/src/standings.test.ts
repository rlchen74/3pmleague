import { describe, it, expect } from 'vitest'
import { summarize, listGames } from './standings.js'

const g = (score: number, wins = 0, dealIns = 0) => ({ playerId: 1, score, wins, dealIns })

describe('summarize', () => {
  it('counts every game when a player has five or fewer', () => {
    expect(summarize([g(10), g(-4), g(3)], 5)).toMatchObject({ games: 3, counted: 3, points: 9 })
  })

  it('drops the lowest score when a player has six games', () => {
    const s = summarize([g(10), g(-8), g(4), g(7), g(1), g(-2)], 5)
    expect(s).toMatchObject({ games: 6, counted: 5, points: 20 })
  })

  it('counts wins and deal-ins from every game, including a dropped one', () => {
    const s = summarize([g(5, 1, 1), g(5, 1, 1), g(5, 1, 1), g(5, 1, 1), g(5, 1, 1), g(-10, 1, 1)], 5)
    expect(s).toMatchObject({ points: 25, wins: 6, dealIns: 6 })
  })

  it('handles a player with no games', () => {
    expect(summarize([], 5)).toEqual({ games: 0, counted: 0, points: 0, wins: 0, dealIns: 0 })
  })
})

const line = (gameId: number, playedOn: string, score: number) => ({
  playerId: 1,
  gameId,
  playedOn,
  score,
  wins: 0,
  dealIns: 0,
})

describe('listGames', () => {
  it('marks every game as counted when there are five or fewer', () => {
    const out = listGames([line(1, '2026-11-01', 4), line(2, '2026-11-08', -3)], 5)
    expect(out.every((g) => g.counted)).toBe(true)
  })

  it('drops the lowest score of six and lists games by date', () => {
    const out = listGames(
      [
        line(1, '2026-11-01', 10),
        line(2, '2026-11-08', -8),
        line(3, '2026-11-15', 4),
        line(4, '2026-11-22', 7),
        line(5, '2026-11-29', 1),
        line(6, '2026-12-06', -2),
      ],
      5,
    )
    expect(out.map((g) => g.gameId)).toEqual([1, 2, 3, 4, 5, 6])
    expect(out.filter((g) => !g.counted).map((g) => g.gameId)).toEqual([2])
  })

  it('keeps the earlier game when scores tie', () => {
    const out = listGames(
      [
        line(1, '2026-11-01', 5),
        line(2, '2026-11-08', 5),
        line(3, '2026-11-15', 5),
        line(4, '2026-11-22', 5),
        line(5, '2026-11-29', 5),
        line(6, '2026-12-06', 5),
      ],
      5,
    )
    expect(out.filter((g) => !g.counted).map((g) => g.gameId)).toEqual([6])
  })
})