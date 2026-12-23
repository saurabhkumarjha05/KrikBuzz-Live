import { Link } from 'react-router-dom'
import type { BallDto, MatchSummaryResponse } from '../../../types/match'
import { battingFigures, bowlingFigures, currentPartnership } from '../../../utils/matchStats'
import { inningsInCycle, ordinal } from '../../../utils/match'

interface PlayersStripProps {
  summary: MatchSummaryResponse
  balls: BallDto[]
}

function teamName(summary: MatchSummaryResponse, key: 'teamOne' | 'teamTwo'): string {
  return key === 'teamOne' ? summary.match.teamOne : summary.match.teamTwo
}

/**
 * Batting figures + current bowler for the live innings.
 * NOTE: the simulator rotates batters through the squad per delivery, so
 * there is no persistent batting pair — the card shows every batter who has
 * faced with honest dismissal status rather than a fictional "crease".
 */
export function PlayersStrip({ summary, balls }: PlayersStripProps) {
  const { score } = summary
  const current = score.current
  const innings = current?.innings ?? null

  if (!current || innings === null) {
    return (
      <p className="rounded-xl border border-outline-variant bg-surface-container shadow-card p-gutter-lg font-body text-body-md text-on-surface-variant">
        Player statistics appear once the first delivery is bowled.
      </p>
    )
  }

  const batting = [...battingFigures(balls, innings)].sort(
    (a, b) => b.runs - a.runs || b.balls - a.balls,
  )
  const bowling = bowlingFigures(balls, innings)
  const partnership = currentPartnership(balls, innings)
  const lastBall = balls.length ? balls[balls.length - 1]! : null
  const bowlerName = lastBall?.bowler ?? null
  const currentBowler = bowlerName ? bowling.find((b) => b.name === bowlerName) : null
  const battingTeam = teamName(summary, current.battingTeam)
  const bowlingTeam = teamName(
    summary,
    current.battingTeam === 'teamOne' ? 'teamTwo' : 'teamOne',
  )

  return (
    <section className="grid grid-cols-1 items-stretch gap-gutter-md lg:grid-cols-12">
      {/* Batters */}
      <div className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container shadow-card lg:col-span-7">
        <div className="flex items-center justify-between border-b border-outline-variant bg-surface-container-low px-gutter-md py-3">
          <h2 className="font-title text-title-md text-on-surface">Batting Figures</h2>
          {partnership.balls > 0 && (
            <span className="font-mono text-mono-sm tabular-nums text-on-surface-variant">
              Since last wicket: {partnership.runs} ({partnership.balls})
            </span>
          )}
        </div>
        {batting.length === 0 ? (
          <p className="px-gutter-md py-4 font-body text-body-sm text-on-surface-variant">
            No batters have faced yet this innings.
          </p>
        ) : (
          <div className="max-h-72 overflow-auto">
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 border-b border-outline-variant bg-surface-container-low">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-label text-label-sm uppercase text-on-surface-variant">Batter</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-label text-label-sm uppercase text-on-surface-variant">R</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-label text-label-sm uppercase text-on-surface-variant">B</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-label text-label-sm uppercase text-on-surface-variant">4s</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-label text-label-sm uppercase text-on-surface-variant">6s</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-label text-label-sm uppercase text-on-surface-variant">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {batting.map((b) => (
                  <tr key={b.name}>
                    <td className="px-4 py-3 font-body text-body-md font-semibold text-on-surface">
                      {b.name}
                      <span className="ml-2 font-body text-body-sm font-normal text-on-surface-variant">
                        {b.dismissed ? `b ${b.dismissedBy ?? '—'}` : 'not out'}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right font-body text-body-md font-bold tabular-nums text-on-surface">{b.runs}</td>
                    <td className="px-3 py-3 text-right font-body text-body-md tabular-nums text-on-surface-variant">{b.balls}</td>
                    <td className="px-3 py-3 text-right font-body text-body-md tabular-nums text-on-surface-variant">{b.fours}</td>
                    <td className="px-3 py-3 text-right font-body text-body-md tabular-nums text-on-surface-variant">{b.sixes}</td>
                    <td className="px-4 py-3 text-right font-mono text-mono-md tabular-nums text-primary">{b.strikeRate.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="border-t border-outline-variant bg-surface-container-low px-gutter-md py-2 font-body text-body-sm text-on-surface-variant">
          {battingTeam} batting • {ordinal(inningsInCycle(innings))} innings
        </p>
      </div>

      {/* Bowler */}
      <div className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container shadow-card lg:col-span-5">
        <div className="flex items-center justify-between border-b border-outline-variant bg-surface-container-low px-gutter-md py-3">
          <h2 className="font-title text-title-md text-on-surface">Current Bowler</h2>
          <span className="font-mono text-mono-sm text-on-surface-variant">{bowlingTeam}</span>
        </div>
        {!currentBowler ? (
          <p className="px-gutter-md py-4 font-body text-body-sm text-on-surface-variant">
            Bowling figures appear after the first delivery.
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead className="border-b border-outline-variant bg-surface-container-low">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-label text-label-sm uppercase text-on-surface-variant">Bowler</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-label text-label-sm uppercase text-on-surface-variant">O</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-label text-label-sm uppercase text-on-surface-variant">M</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-label text-label-sm uppercase text-on-surface-variant">R</th>
                    <th scope="col" className="px-4 py-2.5 text-right font-label text-label-sm uppercase text-on-surface-variant">W</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-label text-label-sm uppercase text-on-surface-variant">Econ</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="px-4 py-3 font-body text-body-md font-semibold text-on-surface">{currentBowler.name}</td>
                    <td className="px-3 py-3 text-right font-body text-body-md tabular-nums text-on-surface-variant">{currentBowler.oversDisplay}</td>
                    <td className="px-3 py-3 text-right font-body text-body-md tabular-nums text-on-surface-variant">{currentBowler.maidens}</td>
                    <td className="px-3 py-3 text-right font-body text-body-md tabular-nums text-on-surface">{currentBowler.runs}</td>
                    <td className="px-4 py-3 text-right font-body text-body-md font-bold tabular-nums text-primary">{currentBowler.wickets}</td>
                    <td className="px-3 py-3 text-right font-mono text-mono-md tabular-nums text-on-surface">{currentBowler.economy.toFixed(2)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-outline-variant bg-surface-container-low px-gutter-md py-3">
              <span className="font-body text-body-sm text-on-surface-variant">
                {currentBowler.legalBalls} legal ball{currentBowler.legalBalls === 1 ? '' : 's'} this innings
              </span>
              <Link
                to="/predictions"
                className="font-label text-label-md text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Predict Now →
              </Link>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
