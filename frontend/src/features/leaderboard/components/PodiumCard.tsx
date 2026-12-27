import { Crown, Medal, Trophy } from 'lucide-react'
import type { LeaderboardEntry } from '../../../types/prediction'
import { Avatar } from '../../../components/ui/Avatar'

interface PodiumCardProps {
  entry: LeaderboardEntry
  rank: 1 | 2 | 3
  isMe: boolean
  /** Extra classes (e.g. responsive order utilities for podium arrangement). */
  className?: string
}

const rankStyles: Record<
  1 | 2 | 3,
  { badge: string; icon: typeof Crown; border: string; chip: string; ribbon: string }
> = {
  1: {
    badge: 'bg-accent text-on-accent',
    icon: Crown,
    border: 'border-2 border-accent/60',
    chip: 'bg-accent-container text-on-accent-container',
    ribbon: 'from-accent/15',
  },
  2: {
    badge: 'bg-surface-container-highest text-on-surface',
    icon: Medal,
    border: 'border border-outline',
    chip: 'bg-surface-container-high text-on-surface-variant',
    ribbon: 'from-outline/30',
  },
  3: {
    badge: 'bg-warning-container text-on-warning-container',
    icon: Trophy,
    border: 'border border-outline-variant',
    chip: 'bg-warning-container/60 text-on-warning-container',
    ribbon: 'from-warning-container/50',
  },
}

/** Top-3 podium card — vertical profile-style winner card. Points and
 *  settled count are the only real metrics returned by the API. */
export function PodiumCard({ entry, rank, isMe, className = '' }: PodiumCardProps) {
  const s = rankStyles[rank]
  const Icon = s.icon
  return (
    <article
      className={`relative flex h-full flex-col overflow-hidden rounded-2xl bg-surface-container shadow-card transition-all duration-200 ${s.border} ${rank === 1 ? 'shadow-gold md:-translate-y-3' : 'hover:-translate-y-0.5 hover:shadow-lift'} ${className}`}
    >
      {/* Rank ribbon — subtle tonal band, not a heavy gradient */}
      <div className={`h-1.5 w-full bg-linear-to-r ${s.ribbon} to-transparent`} aria-hidden />
      <div className="flex flex-1 flex-col gap-gutter-md p-gutter-lg">
        <div className="flex items-center justify-between">
          <span
            className={`rounded-full px-3 py-1 font-label text-label-sm uppercase tracking-wide ${s.badge}`}
          >
            #{rank} {rank === 1 ? 'Champion' : 'Rank'}
          </span>
          <span className={`flex size-11 items-center justify-center rounded-xl ${s.chip}`}>
            <Icon className="size-5" aria-hidden />
          </span>
        </div>
        <div className="flex flex-col items-center gap-2 text-center">
          <Avatar name={entry.name} size="xl" />
          <h2 className="w-full truncate font-headline text-headline-sm text-on-surface">
            {entry.name}
            {isMe && <span className="ml-1.5 font-label text-label-sm text-primary">(you)</span>}
          </h2>
        </div>
        <div className="mt-auto grid grid-cols-2 gap-2 border-t border-outline-variant pt-gutter-sm">
          <div className="text-center">
            <span className="block font-label text-label-sm text-on-surface-variant">Points</span>
            <span className="font-headline text-title-lg tabular-nums text-primary">
              {entry.points}
            </span>
          </div>
          <div className="text-center">
            <span className="block font-label text-label-sm text-on-surface-variant">Settled</span>
            <span className="font-headline text-title-lg tabular-nums text-on-surface">
              {entry.settledPredictions}
            </span>
          </div>
        </div>
      </div>
    </article>
  )
}
