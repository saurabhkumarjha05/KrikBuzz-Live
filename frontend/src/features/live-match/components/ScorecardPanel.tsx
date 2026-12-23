import type { BallDto, MatchSummaryResponse } from '../../../types/match'
import { battingFigures, bowlingFigures } from '../../../utils/matchStats'
import { inningsInCycle, ordinal } from '../../../utils/match'

interface ScorecardPanelProps {
  summary: MatchSummaryResponse
  balls: BallDto[]
}

function teamName(summary: MatchSummaryResponse, key: 'teamOne' | 'teamTwo'): string {
  return key === 'teamOne' ? summary.match.teamOne : summary.match.teamTwo
}

/**
 * Scorecard for the current innings only — the retained ball window covers
 * the live innings, but earlier innings are outside the fetched tail, so
 * only the in-progress card is shown (honest scope, no fabricated dismissals).
 */
export function ScorecardPanel({ summary, balls }: ScorecardPanelProps) {
  const { score } = summary
  const current = score.current

  if (!current) {
    return (
      <div className="rounded-xl border border-outline-variant bg-surface-container shadow-card p-gutter-lg">
        <p className="font-body text-body-md text-on-surface-variant">
          The scorecard will appear once play begins.
        </p>
      </div>
    )
  }

  const batting = battingFigures(balls, current.innings)
  const bowling = bowlingFigures(balls, current.innings)
  const battingTeam = teamName(summary, current.battingTeam)
  const bowlingTeam = teamName(
    summary,
    current.battingTeam === 'teamOne' ? 'teamTwo' : 'teamOne',
  )

  return (
    <div className="grid grid-cols-1 gap-gutter-md xl:grid-cols-2">
      {/* Batting card */}
      <div className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container shadow-card">
        <div className="flex items-center justify-between border-b border-outline-variant bg-surface-container-low px-gutter-md py-3">
          <h3 className="font-title text-title-md text-on-surface">
            {battingTeam} — {ordinal(inningsInCycle(current.innings))} Innings
          </h3>
          <span className="font-mono text-mono-md tabular-nums text-primary">
            {current.runs}/{current.wickets} ({current.oversDisplay} ov)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead className="border-b border-outline-variant bg-surface-container-low">
              <tr>
                <th scope="col" className="px-4 py-3 font-label text-label-sm uppercase text-on-surface-variant">Batter</th>
                <th scope="col" className="px-4 py-3 font-label text-label-sm uppercase text-on-surface-variant">How out</th>
                <th scope="col" className="px-3 py-3 text-right font-label text-label-sm uppercase text-on-surface-variant">R</th>
                <th scope="col" className="px-3 py-3 text-right font-label text-label-sm uppercase text-on-surface-variant">B</th>
                <th scope="col" className="px-4 py-3 text-right font-label text-label-sm uppercase text-on-surface-variant">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {batting.map((b) => (
                <tr key={b.name}>
                  <td className="px-4 py-3 font-body text-body-md font-semibold text-on-surface">
                    {b.name}
                  </td>
                  <td className="px-4 py-3 font-body text-body-sm text-on-surface-variant">
                    {b.dismissed ? `b ${b.dismissedBy ?? '—'}` : 'not out'}
                  </td>
                  <td className="px-3 py-3 text-right font-body text-body-md font-bold tabular-nums text-on-surface">{b.runs}</td>
                  <td className="px-3 py-3 text-right font-body text-body-md tabular-nums text-on-surface-variant">{b.balls}</td>
                  <td className="px-4 py-3 text-right font-mono text-mono-md tabular-nums text-on-surface-variant">{b.strikeRate.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bowling card */}
      <div className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container shadow-card">
        <div className="border-b border-outline-variant bg-surface-container-low px-gutter-md py-3">
          <h3 className="font-title text-title-md text-on-surface">
            {bowlingTeam} Bowling
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead className="border-b border-outline-variant bg-surface-container-low">
              <tr>
                <th scope="col" className="px-4 py-3 font-label text-label-sm uppercase text-on-surface-variant">Bowler</th>
                <th scope="col" className="px-3 py-3 text-right font-label text-label-sm uppercase text-on-surface-variant">O</th>
                <th scope="col" className="px-3 py-3 text-right font-label text-label-sm uppercase text-on-surface-variant">M</th>
                <th scope="col" className="px-3 py-3 text-right font-label text-label-sm uppercase text-on-surface-variant">R</th>
                <th scope="col" className="px-3 py-3 text-right font-label text-label-sm uppercase text-on-surface-variant">W</th>
                <th scope="col" className="px-4 py-3 text-right font-label text-label-sm uppercase text-on-surface-variant">Econ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {bowling.map((b) => (
                <tr key={b.name}>
                  <td className="px-4 py-3 font-body text-body-md font-semibold text-on-surface">{b.name}</td>
                  <td className="px-3 py-3 text-right font-body text-body-md tabular-nums text-on-surface-variant">{b.oversDisplay}</td>
                  <td className="px-3 py-3 text-right font-body text-body-md tabular-nums text-on-surface-variant">{b.maidens}</td>
                  <td className="px-3 py-3 text-right font-body text-body-md tabular-nums text-on-surface">{b.runs}</td>
                  <td className="px-3 py-3 text-right font-body text-body-md font-bold tabular-nums text-primary">{b.wickets}</td>
                  <td className="px-4 py-3 text-right font-mono text-mono-md tabular-nums text-on-surface-variant">{b.economy.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
