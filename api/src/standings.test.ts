import { describe, it, expect } from 'vitest'
import { summarize } from './standings.js'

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