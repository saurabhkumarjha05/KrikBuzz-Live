import type { MatchSummaryResponse } from '../../../types/match'
import { inningsInCycle, ordinal } from '../../../utils/match'

interface MatchInfoPanelProps {
  summary: MatchSummaryResponse
  venue: string | null
}

/** Match metadata — only fields that exist in the backend schema. */
export function MatchInfoPanel({ summary, venue }: MatchInfoPanelProps) {
  const { match, score } = summary
  const current = score.current

  const rows: Array<{ label: string; value: string }> = [
    { label: 'Match', value: `${match.teamOne} vs ${match.teamTwo}` },
    { label: 'Status', value: match.status.charAt(0) + match.status.slice(1).toLowerCase() },
    ...(venue ? [{ label: 'Venue', value: venue }] : []),
    {
      label: 'Overs per innings',
      value: match.oversPerInnings != null ? String(match.oversPerInnings) : 'Not set',
    },
    ...(current
      ? [
          {
            label: 'Current innings',
            value: `${ordinal(inningsInCycle(current.innings))} (${current.battingTeam === 'teamOne' ? match.teamOne : match.teamTwo} batting)`,
          },
        ]
      : []),
  ]

  return (
    <div className="grid grid-cols-1 gap-gutter-md rounded-xl border border-outline-variant bg-surface-container shadow-card p-gutter-lg sm:grid-cols-2">
      {rows.map((row) => (
        <div key={row.label}>
          <span className="block font-label text-label-sm uppercase text-on-surface-variant">
            {row.label}
          </span>
          <p className="mt-1 font-body text-body-md text-on-surface">{row.value}</p>
        </div>
      ))}
      <p className="font-body text-body-sm text-on-surface-variant sm:col-span-2">
        Toss, umpire and series details are not tracked by the live data feed.
      </p>
    </div>
  )
}
