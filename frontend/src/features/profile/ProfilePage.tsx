import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BadgeCheck, Crown, LogOut, ShieldCheck, Trophy } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { PageContainer } from '../../components/common/PageContainer'
import { PageHeader } from '../../components/common/PageHeader'
import { WicketAlertsToggle } from '../../components/pwa/WicketAlertsToggle'
import { Avatar } from '../../components/ui/Avatar'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { getLeaderboard } from '../../services/predictions'
import { LIVE_MATCH_ID } from '../../services/matches'
import type { LeaderboardEntry } from '../../types/prediction'

function memberSince(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString([], { year: 'numeric', month: 'long', day: 'numeric' })
}

export function ProfilePage() {
  const { user, logout } = useAuth()
  const [myEntry, setMyEntry] = useState<LeaderboardEntry | null>(null)
  const [myRank, setMyRank] = useState<number | null>(null)
  const [boardLoaded, setBoardLoaded] = useState(false)

  useEffect(() => {
    let alive = true
    getLeaderboard(LIVE_MATCH_ID)
      .then((entries) => {
        if (!alive || !user) return
        const idx = entries.findIndex((e) => e.userId === user.id)
        if (idx >= 0) {
          setMyEntry(entries[idx]!)
          setMyRank(idx + 1)
        }
        setBoardLoaded(true)
      })
      .catch(() => alive && setBoardLoaded(true))
    return () => {
      alive = false
    }
  }, [user])

  if (!user) return null // RequireAuth guarantees a user here

  const isAdmin = user.role === 'ADMIN'

  return (
    <PageContainer>
      <PageHeader title="Profile" subtitle="Your account, alerts and prediction standing." />

      {/* Notification settings */}
      <section className="mb-gutter-lg rounded-xl border border-outline-variant bg-surface-container p-gutter-lg shadow-card">
        <h2 className="mb-2 font-headline text-body-lg font-bold text-on-surface">Notifications</h2>
        <WicketAlertsToggle matchId="demo" />
      </section>

      <div className="flex flex-col gap-gutter-lg">
        {/* Identity header */}
        <section className="flex flex-col gap-gutter-md rounded-xl border border-outline-variant bg-surface-container p-gutter-lg shadow-card sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-gutter-md">
            <Avatar name={user.name} size="xl" />
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-headline text-headline-lg text-on-surface">{user.name}</h1>
                <Badge tone={isAdmin ? 'warning' : 'primary'}>
                  {isAdmin ? (
                    <span className="inline-flex items-center gap-1">
                      <ShieldCheck className="size-3.5" aria-hidden /> ADMIN
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      <BadgeCheck className="size-3.5" aria-hidden /> FAN
                    </span>
                  )}
                </Badge>
              </div>
              <p className="font-body text-body-md text-on-surface-variant">{user.email}</p>
              {user.createdAt && (
                <p className="font-mono text-mono-sm tabular-nums text-on-surface-variant">
                  Member since {memberSince(user.createdAt)}
                </p>
              )}
            </div>
          </div>
          {isAdmin && (
            <Link to="/admin">
              <Button variant="secondary" size="sm">
                <ShieldCheck className="size-4" aria-hidden />
                Admin Dashboard
              </Button>
            </Link>
          )}
        </section>

        {/* Prediction standing — real leaderboard data only */}
        <section className="grid grid-cols-1 gap-gutter-md sm:grid-cols-3">
          <article className="flex flex-col gap-1 rounded-xl border border-outline-variant bg-surface-container p-gutter-md shadow-card">
            <span className="font-label text-label-sm uppercase text-on-surface-variant">Rank</span>
            <span className="font-headline text-headline-md tabular-nums text-on-surface">
              {myRank ? `#${myRank}` : '—'}
            </span>
            <span className="font-mono text-mono-sm tabular-nums text-on-surface-variant">
              {boardLoaded ? (myRank ? 'on this match' : 'not ranked yet') : 'loading…'}
            </span>
          </article>
          <article className="flex flex-col gap-1 rounded-xl border border-outline-variant bg-surface-container p-gutter-md shadow-card">
            <span className="font-label text-label-sm uppercase text-on-surface-variant">
              Settled Points
            </span>
            <span className="font-headline text-headline-md tabular-nums text-primary">
              {myEntry ? myEntry.points : '—'}
            </span>
            <span className="font-mono text-mono-sm tabular-nums text-on-surface-variant">
              {myEntry ? 'this match' : boardLoaded ? 'no settled predictions' : 'loading…'}
            </span>
          </article>
          <article className="flex flex-col gap-1 rounded-xl border border-outline-variant bg-surface-container p-gutter-md shadow-card">
            <span className="font-label text-label-sm uppercase text-on-surface-variant">
              Settled Predictions
            </span>
            <span className="font-headline text-headline-md tabular-nums text-on-surface">
              {myEntry ? myEntry.settledPredictions : '—'}
            </span>
            <span className="font-mono text-mono-sm tabular-nums text-on-surface-variant">
              exact=10 · adjacent=3 pts
            </span>
          </article>
        </section>

        {/* Account details — read-only; no profile-update API exists */}
        <section className="rounded-xl border border-outline-variant bg-surface-container shadow-card">
          <header className="border-b border-outline-variant bg-surface-container-low px-gutter-lg py-gutter-md">
            <h2 className="font-headline text-headline-sm text-on-surface">Account</h2>
          </header>
          <dl className="grid grid-cols-1 gap-gutter-md p-gutter-lg sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <dt className="font-label text-label-sm uppercase text-on-surface-variant">Full name</dt>
              <dd className="font-body text-body-md text-on-surface">{user.name}</dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="font-label text-label-sm uppercase text-on-surface-variant">Email</dt>
              <dd className="font-body text-body-md text-on-surface">{user.email}</dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="font-label text-label-sm uppercase text-on-surface-variant">Role</dt>
              <dd className="font-body text-body-md text-on-surface">
                {isAdmin ? 'Administrator' : 'Fan'}
              </dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="font-label text-label-sm uppercase text-on-surface-variant">
                Member since
              </dt>
              <dd className="font-body text-body-md text-on-surface">
                {user.createdAt ? memberSince(user.createdAt) : '—'}
              </dd>
            </div>
          </dl>
          <div className="flex flex-col gap-gutter-sm border-t border-outline-variant px-gutter-lg py-gutter-md sm:flex-row sm:items-center sm:justify-between">
            <p className="font-body text-body-sm text-on-surface-variant">
              Profile editing isn't available yet — your details are managed by your
              Krikbuzz account.
            </p>
            <Button variant="danger" size="sm" onClick={() => void logout()}>
              <LogOut className="size-4" aria-hidden />
              Log out
            </Button>
          </div>
        </section>

        {!isAdmin && (
          <Link
            to="/leaderboard"
            className="group flex items-center justify-between rounded-xl border border-outline-variant bg-surface-container p-gutter-md shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-lift focus-visible:outline-2 focus-visible:outline-primary"
          >
            <div className="flex items-center gap-3">
              <Trophy className="size-5 text-primary" aria-hidden />
              <div>
                <p className="font-label text-label-md text-on-surface">View the Leaderboard</p>
                <p className="font-body text-body-sm text-on-surface-variant">
                  See where you rank across all fans
                </p>
              </div>
            </div>
            <Crown className="size-5 text-on-surface-variant transition-transform group-hover:-translate-y-0.5" aria-hidden />
          </Link>
        )}
      </div>
    </PageContainer>
  )
}
