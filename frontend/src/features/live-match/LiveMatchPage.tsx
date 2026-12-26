import { useState } from 'react'
import { Link } from 'react-router-dom'
import { PageContainer } from '../../components/common/PageContainer'
import { LoadingState } from '../../components/common/LoadingState'
import { ErrorState } from '../../components/common/FeedbackStates'
import { Button } from '../../components/ui/Button'
import { Tabs, TabsPanel } from '../../components/ui/Tabs'
import { Radio, FileText, Info, Sparkles } from 'lucide-react'
import { useLiveMatch } from './useLiveMatch'
import { LIVE_MATCH_ID } from '../../services/matches'
import { ScoreboardHero } from './components/ScoreboardHero'
import { PlayersStrip } from './components/PlayersStrip'
import { CommentaryPanel } from './components/CommentaryPanel'
import { ScorecardPanel } from './components/ScorecardPanel'
import { MatchInfoPanel } from './components/MatchInfoPanel'

export function LiveMatchPage() {
  const { summary, balls, commentaries, venue, connState, loading, error, reload, reconnect, offline, cachedAt } =
    useLiveMatch(LIVE_MATCH_ID)
  const [tab, setTab] = useState('commentary')

  return (
    <PageContainer>
      {loading && !summary ? (
        <LoadingState label="Loading live match…" />
      ) : error && !summary ? (
        <ErrorState
          icon={Radio}
          title="Live match unavailable"
          description={error}
          action={
            <Button variant="secondary" size="sm" onClick={() => void reload()}>
              Retry
            </Button>
          }
        />
      ) : summary ? (
        <div className="flex flex-col gap-gutter-lg">
          <ScoreboardHero
            summary={summary}
            balls={balls}
            venue={venue}
            connState={connState}
          />

          <PlayersStrip summary={summary} balls={balls} />

          <section className="flex flex-col gap-gutter-md">
            <Tabs
              aria-label="Match Centre Views"
              className="w-full min-w-0"
              tabs={[
                { id: 'commentary', label: 'Commentary', icon: FileText },
                { id: 'scorecard', label: 'Scorecard', icon: Radio },
                { id: 'info', label: 'Match Info', icon: Info },
              ]}
              value={tab}
              onChange={setTab}
            >
              <div className="flex flex-col gap-gutter-md pt-gutter-md">
                <TabsPanel value="commentary">
                  <CommentaryPanel balls={balls} commentaries={commentaries} />
                </TabsPanel>
                <TabsPanel value="scorecard">
                  <ScorecardPanel summary={summary} balls={balls} />
                </TabsPanel>
                <TabsPanel value="info">
                  <MatchInfoPanel summary={summary} venue={venue} />
                </TabsPanel>
              </div>
            </Tabs>

            {/* Ask AI — below the card section on all sizes; centered on
                mobile, right-aligned from sm up. Sits above the bottom-nav
                clearance provided by PageContainer. */}
            <div className="flex justify-center sm:justify-end">
              <Link
                to="/ask"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-primary/50 bg-primary-container px-4 py-2 font-label text-label-lg text-on-primary-container shadow-card transition-all duration-150 hover:-translate-y-0.5 hover:border-primary hover:bg-primary hover:text-on-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Sparkles className="size-4" aria-hidden />
                Ask the Match AI
              </Link>
            </div>
          </section>

          {offline && (
            <div className="flex items-center justify-between gap-gutter-md rounded-lg border border-tertiary bg-tertiary-container px-gutter-md py-3">
              <p className="font-body text-body-sm text-on-tertiary-container">
                Offline — showing last updated score
                {cachedAt ? ` (${new Date(cachedAt).toLocaleTimeString()})` : ''}. Live updates resume when you reconnect.
              </p>
              <Button variant="secondary" size="sm" onClick={reconnect}>
                Reconnect
              </Button>
            </div>
          )}

          {connState === 'disconnected' && !offline && (
            <div className="flex items-center justify-between gap-gutter-md rounded-lg border border-error bg-error-container px-gutter-md py-3">
              <p className="font-body text-body-sm text-on-error-container">
                Live updates are offline. Scores may be stale.
              </p>
              <Button variant="secondary" size="sm" onClick={reconnect}>
                Reconnect
              </Button>
            </div>
          )}
        </div>
      ) : null}
    </PageContainer>
  )
}
