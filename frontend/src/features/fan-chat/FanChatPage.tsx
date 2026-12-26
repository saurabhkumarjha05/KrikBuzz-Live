import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { MessagesSquare, ShieldCheck, Gauge, ChevronRight } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { PageContainer } from '../../components/common/PageContainer'
import { PageHeader } from '../../components/common/PageHeader'
import { ConnectionBadge } from '../live-match/components/ConnectionBadge'
import { LiveBadge, SimulatedBadge } from '../../components/ui/Badge'
import { getMatchSummary, LIVE_MATCH_ID } from '../../services/matches'
import type { MatchSummaryResponse } from '../../types/match'
import { useChat } from './useChat'
import { MessageList } from './components/MessageList'
import { ChatComposer } from './components/ChatComposer'

export function FanChatPage() {
  const { user } = useAuth()
  const chat = useChat(user?.name)
  const [summary, setSummary] = useState<MatchSummaryResponse | null>(null)

  useEffect(() => {
    let alive = true
    getMatchSummary(LIVE_MATCH_ID)
      .then((s) => alive && setSummary(s))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  const isFan = user?.role === 'FAN'
  const blockedReason = !user ? 'guest' : !isFan ? 'role' : null
  const scoreLine = summary?.score.current
    ? `${summary.match.teamOne} ${summary.score.current.runs}/${summary.score.current.wickets} (${summary.score.current.oversDisplay} ov)`
    : null

  return (
    <PageContainer>
      <PageHeader
        title="Fan Chat"
        subtitle={
          summary
            ? `${summary.match.teamOne} vs ${summary.match.teamTwo}${scoreLine ? ` • ${scoreLine}` : ''}`
            : 'Live match-day conversation'
        }
        actions={
          <div className="flex items-center gap-gutter-sm">
            {summary?.match.status === 'LIVE' && <LiveBadge />}
            <SimulatedBadge />
            <ConnectionBadge state={chat.conn} />
          </div>
        }
      />

      <div className="grid grid-cols-1 items-start gap-gutter-lg lg:grid-cols-12">
        {/* Chat stream */}
        <section className="flex h-[70dvh] flex-col overflow-hidden rounded-xl border border-outline-variant bg-surface-container shadow-card lg:col-span-8 lg:h-[75dvh]">
          <header className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-outline-variant bg-surface-container-low px-gutter-lg py-gutter-md">
            <div className="flex items-center gap-3">
              <span className="size-2.5 rounded-full bg-primary" aria-hidden />
              <div>
                <h2 className="font-headline text-headline-sm text-on-surface">
                  {summary ? `${summary.match.teamOne} vs ${summary.match.teamTwo}` : 'Live Fan Room'}
                </h2>
                <p className="font-mono text-mono-sm tabular-nums text-on-surface-variant">
                  {scoreLine ?? 'Connecting…'}
                </p>
              </div>
            </div>
          </header>

          <MessageList
            messages={chat.messages}
            status={chat.status}
            isOwn={chat.isOwn}
            hasOlder={chat.hasOlder}
            loadingOlder={chat.loadingOlder}
            onLoadOlder={() => void chat.loadOlder()}
            onRetry={() => void chat.reload()}
          />

          <ChatComposer
            canSend={isFan}
            blockedReason={blockedReason}
            sending={chat.sending}
            sendError={chat.sendError}
            onSend={(t) => void chat.send(t)}
            onClearError={chat.clearSendError}
          />
        </section>

        {/* Side panel */}
        <aside className="flex flex-col gap-gutter-md lg:col-span-4">
          <div className="rounded-xl border border-outline-variant bg-surface-container p-gutter-lg shadow-card">
            <h3 className="flex items-center gap-2 font-headline text-headline-sm text-on-surface">
              <ShieldCheck className="size-5 text-primary" aria-hidden />
              Room Guidelines
            </h3>
            <ul className="mt-gutter-sm flex flex-col gap-2 font-body text-body-sm text-on-surface-variant">
              <li className="flex gap-2">
                <Gauge className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                Rate limit: 5 messages per 10 seconds per fan.
              </li>
              <li className="flex gap-2">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                Every message is reviewed by AI moderation before it appears.
              </li>
              <li className="flex gap-2">
                <MessagesSquare className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                Keep it match-focused and respectful — abuse is rejected.
              </li>
            </ul>
          </div>

          <Link
            to="/live"
            className="group flex items-center justify-between rounded-xl border border-outline-variant bg-surface-container p-gutter-md shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-lift focus-visible:outline-2 focus-visible:outline-primary"
          >
            <div>
              <p className="font-label text-label-md text-on-surface">Watch the Live Match Centre</p>
              <p className="font-body text-body-sm text-on-surface-variant">
                Score, commentary and ball-by-ball
              </p>
            </div>
            <ChevronRight className="size-5 text-on-surface-variant transition-transform group-hover:translate-x-0.5" aria-hidden />
          </Link>
        </aside>
      </div>
    </PageContainer>
  )
}
