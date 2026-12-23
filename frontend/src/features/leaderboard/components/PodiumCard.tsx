import { Crown, Medal, Trophy } from 'lucide-react'
import type { LeaderboardEntry } from '../../../types/prediction'
import { Avatar } from '../../../components/ui/Avatar'

interface PodiumCardProps {
  entry: LeaderboardEntry
  rank: 1 | 2 | 3
  isMe: boolean
}

const rankStyles: Record<1 | 2 | 3, { badge: string; icon: typeof Crown; border: string; chip: string }> = {
  1: {
    badge: 'bg-accent text-on-accent',
    icon: Crown,
    border: 'border-2 border-accent/60',
    chip: 'bg-accent-container text-on-accent-container',
  },
  2: {
    badge: 'bg-surface-container-highest text-on-surface',
    icon: Medal,
    border: 'border border-outline',
    chip: 'bg-surface-container-high text-on-surface-variant',
  },
  3: {
    badge: 'bg-warning-container text-on-warning-container',
    icon: Trophy,
    border: 'border border-outline-variant',
    chip: 'bg-warning-container/60 text-on-warning-container',
  },
}

/** Top-3 podium card — points and settled count are the only real metrics. */
export function PodiumCard({ entry, rank, isMe }: PodiumCardProps) {
  const s = rankStyles[rank]
  const Icon = s.icon
  return (
    <article
      className={`relative flex h-full flex-col justify-between gap-gutter-md rounded-xl bg-surface-container p-gutter-lg shadow-card transition-all duration-200 ${s.border} ${rank === 1 ? 'shadow-gold md:-translate-y-2' : 'hover:-translate-y-0.5 hover:shadow-lift'}`}
    >
      <div className="flex items-center justify-between">
        <span
          className={`rounded-full px-2.5 py-0.5 font-label text-label-sm uppercase ${s.badge}`}
        >
          #{rank} {rank === 1 ? 'Leader' : 'Rank'}
        </span>
        <span className={`flex size-10 items-center justify-center rounded-lg ${s.chip}`}>
          <Icon className="size-5" aria-hidden />
        </span>
      </div>
      <div className="flex items-center gap-3">
        <Avatar name={entry.name} size="lg" />
        <div className="min-w-0">
          <h2 className="truncate font-headline text-headline-sm text-on-surface">
            {entry.name}
            {isMe && <span className="ml-1.5 font-label text-label-sm text-primary">(you)</span>}
          </h2>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 border-t border-outline-variant pt-gutter-sm">
        <div>
          <span className="block font-label text-label-sm text-on-surface-variant">Points</span>
          <span className="font-headline text-title-md tabular-nums text-primary">
            {entry.points}
          </span>
        </div>
        <div>
          <span className="block font-label text-label-sm text-on-surface-variant">Settled</span>
          <span className="font-headline text-title-md tabular-nums text-on-surface">
            {entry.settledPredictions}
          </span>
        </div>
      </div>
    </article>
  )
}
