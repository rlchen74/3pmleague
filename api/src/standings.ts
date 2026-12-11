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