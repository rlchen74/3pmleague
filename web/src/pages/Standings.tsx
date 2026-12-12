import { Fragment, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../api'
import { Tile } from '../tiles'
import { GAMES_COUNTED, MAX_GAMES } from '../../../shared/schemas'

interface GameLine {
  gameId: number
  playedOn: string
  score: number
  wins: number
  dealIns: number
  counted: boolean
}
interface Row {
  id: number
  firstName: string
  tile: string | null
  games: number
  counted: number
  points: number
  wins: number
  dealIns: number
  log?: GameLine[]
}
type Season = { id: number; name: string; isCurrent: boolean }

const shortDate = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

export default function Standings() {
  const [picked, setPicked] = useState<number | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const { data: seasons = [] } = useQuery({
    queryKey: ['seasons'],
    queryFn: () => api<Season[]>('/api/seasons'),
  })
  const seasonId = picked ?? seasons.find((s) => s.isCurrent)?.id ?? null

  const { data, isLoading, isError } = useQuery({
    queryKey: ['standings', seasonId],
    queryFn: () => api<Row[]>(`/api/standings${seasonId ? `?seasonId=${seasonId}` : ''}`),
  })

  if (isLoading) return <p>Loading standings...</p>
  if (isError || !data) return <p>Couldn't load standings. Try refreshing.</p>

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Standings</h1>
        {seasons.length > 1 && (
          <select
            value={seasonId ?? ''}
            onChange={(e) => {
              setPicked(Number(e.target.value))
              setOpen(null)
            }}
            className="rounded-lg border border-brand-300 bg-white p-2 text-sm"
          >
            {seasons.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.isCurrent ? ' (current)' : ''}
              </option>
            ))}
          </select>
        )}
      </div>
      <p className="mb-2 text-xs text-slate-600">
        Points are each player's best {GAMES_COUNTED} games. GP is all counted games played, up to{' '}
        {MAX_GAMES}. Tap a name to see their games.
      </p>
      <div className="overflow-x-auto rounded-lg bg-white shadow">
        <table className="w-full min-w-[34rem] text-left text-sm">
          <thead className="bg-brand-100 text-brand-900">
            <tr>
              <th className="p-3">#</th>
              <th className="p-3">Player</th>
              <th className="p-3 text-right">Pts</th>
              <th className="p-3 text-right">GP</th>
              <th className="p-3 text-right">Avg</th>
              <th className="p-3 text-right">Wins</th>
              <th className="p-3 text-right">Deal-ins</th>
            </tr>
          </thead>
          <tbody>
            {data.map((r, i) => {
              const isOpen = open === r.id
              const log = r.log ?? []
              return (
                <Fragment key={r.id}>
                  <tr className="border-t border-brand-100">
                    <td className="p-3">{i + 1}</td>
                    <td className="min-w-[11rem] p-3 font-semibold">
                      <button
                        onClick={() => setOpen(isOpen ? null : r.id)}
                        aria-expanded={isOpen}
                        className="flex w-full items-center gap-2 text-left"
                      >
                        {r.tile && (
                          <Tile
                            t={r.tile}
                            className="shrink-0 text-4xl leading-none text-brand-900"
                          />
                        )}
                        <span className="min-w-0 break-words">{r.firstName}</span>
                        <span className="ml-auto shrink-0 pl-1 text-xs text-brand-700">
                          {isOpen ? '▲' : '▼'}
                        </span>
                      </button>
                    </td>
                    <td className="p-3 text-right font-bold">{r.points}</td>
                    <td className="p-3 text-right">{r.games}</td>
                    <td className="p-3 text-right">
                      {r.counted ? (r.points / r.counted).toFixed(1) : '–'}
                    </td>
                    <td className="p-3 text-right">{r.wins}</td>
                    <td className="p-3 text-right">{r.dealIns}</td>
                  </tr>
                  {isOpen && (
                    <tr className="bg-brand-50">
                      <td colSpan={7} className="px-3 pb-3 pt-1">
                        {log.length === 0 ? (
                          <p className="text-sm text-slate-600">No counted games yet.</p>
                        ) : (
                          <>
                            <p className="mb-1 text-xs text-slate-600">
                              {r.counted === r.games
                                ? `All ${r.games} game${r.games === 1 ? '' : 's'} count.`
                                : `Best ${r.counted} of ${r.games} games count.`}
                            </p>
                            <table className="w-full text-left text-xs">
                              <thead className="text-slate-500">
                                <tr>
                                  <th className="py-1 pr-2 font-semibold">Date</th>
                                  <th className="py-1 pr-2 text-right font-semibold">Score</th>
                                  <th className="py-1 pr-2 text-right font-semibold">Wins</th>
                                  <th className="py-1 pr-2 text-right font-semibold">Deal-ins</th>
                                  <th className="py-1 text-right font-semibold" />
                                </tr>
                              </thead>
                              <tbody>
                                {log.map((g) => (
                                  <tr
                                    key={g.gameId}
                                    className={g.counted ? '' : 'text-slate-400'}
                                  >
                                    <td className="py-1 pr-2">{shortDate(g.playedOn)}</td>
                                    <td className="py-1 pr-2 text-right font-semibold">
                                      {g.score}
                                    </td>
                                    <td className="py-1 pr-2 text-right">{g.wins}</td>
                                    <td className="py-1 pr-2 text-right">{g.dealIns}</td>
                                    <td className="py-1 text-right">
                                      {g.counted ? (
                                        <span className="rounded-full bg-brand-700 px-2 py-0.5 text-[10px] font-semibold text-white">
                                          Counts
                                        </span>
                                      ) : (
                                        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold">
                                          Dropped
                                        </span>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}