import { useNavigate } from 'react-router-dom'
import { CalendarDays, Globe, MessageCircle, Radio, Sparkles, Target, Trophy } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { Button } from '../../components/ui/Button'
import { PageContainer } from '../../components/common/PageContainer'
import { PageHeader } from '../../components/common/PageHeader'
import { SectionHeader } from '../../components/common/SectionHeader'
import { LoadingState } from '../../components/common/LoadingState'
import { EmptyState, ErrorState } from '../../components/common/FeedbackStates'
import { FeaturedMatchCard } from './components/FeaturedMatchCard'
import { RealMatchesSection } from './components/RealMatchesSection'
import { RecentUpdatesCard } from './components/RecentUpdatesCard'
import { FeatureCard } from './components/FeatureCard'
import { useMatchDashboard } from './useMatchDashboard'

const FEATURES = [
  {
    to: '/predictions',
    icon: Target,
    title: 'Over Predictions',
    description: 'Pick the run bracket for the next over and climb the fan leaderboard.',
  },
  {
    to: '/leaderboard',
    icon: Trophy,
    title: 'Fan Leaderboard',
    description: 'Track top predictors and see where you stand after every over.',
  },
  {
    to: '/chat',
    icon: MessageCircle,
    title: 'Fan Chat',
    description: 'React to every ball with fans watching the same match.',
  },
  {
    to: '/ask',
    icon: Sparkles,
    title: 'Ask the Match',
    description: 'Ask the AI analyst anything about the live match data.',
  },
] as const

export function DashboardPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { data, loading, error, reload } = useMatchDashboard()

  const subtitle = user
    ? `Welcome back, ${user.name} — real fixtures via CricketData plus a fully interactive simulated match.`
    : 'Real fixtures via CricketData plus a fully interactive simulated match.'

  const scrollToLiveCricket = () => {
    document.getElementById('live-cricket')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <PageContainer>
      <PageHeader
        title="Match Centre Overview"
        subtitle={subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <Button
              variant="secondary"
              size="sm"
              icon={<Globe className="size-4" aria-hidden />}
              onClick={scrollToLiveCricket}
            >
              Explore Real Matches
            </Button>
            <Button icon={<Radio className="size-4" aria-hidden />} onClick={() => navigate('/live')}>
              Try Interactive Demo
            </Button>
          </div>
        }
      />

      {loading && !data ? (
        <LoadingState label="Loading live match…" />
      ) : error && !data ? (
        <ErrorState
          icon={Radio}
          title="Match data unavailable"
          description={error}
          action={
            <Button variant="secondary" size="sm" onClick={() => void reload()}>
              Retry
            </Button>
          }
        />
      ) : data ? (
        <>
          {/* Interactive demo — simulated match, clearly labeled. */}
          <section className="flex flex-col gap-gutter-md">
            <SectionHeader
              title="Interactive Demo"
              subtitle="Simulated match data — predictions, chat, commentary and Ask the Match all run live on this demo."
            />
            <div className="grid grid-cols-1 items-stretch gap-gutter-lg lg:grid-cols-12">
              <div className="lg:col-span-8">
                <FeaturedMatchCard summary={data.summary} balls={data.balls} />
              </div>
              <div className="lg:col-span-4">
                <RecentUpdatesCard
                  balls={data.balls}
                  commentaries={data.commentaries}
                  score={data.summary.score}
                />
              </div>
            </div>
          </section>

          {/* Demo feature navigation — all demo-scoped experiences. */}
          <section className="flex flex-col gap-gutter-md">
            <SectionHeader
              title="Demo Features"
              subtitle="Jump into the interactive experiences — they run on the simulated match."
            />
            <div className="grid grid-cols-1 items-stretch gap-gutter-md sm:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map((f) => (
                <FeatureCard key={f.to} {...f} />
              ))}
            </div>
          </section>

          {/* Real provider-sourced matches — scorecard-level only, isolated
              from the demo match pipeline. */}
          <RealMatchesSection />

          {/* Upcoming matches — the backend exposes no schedule endpoint, so
              this section intentionally shows an empty state rather than
              invented fixtures. */}
          <section className="flex flex-col gap-gutter-md">
            <SectionHeader title="Upcoming Matches" />
            <EmptyState
              icon={CalendarDays}
              title="No upcoming matches scheduled"
              description="Real fixtures will appear here when the schedule is published. The interactive demo above is simulated match data."
            />
          </section>
        </>
      ) : null}
    </PageContainer>
  )
}
