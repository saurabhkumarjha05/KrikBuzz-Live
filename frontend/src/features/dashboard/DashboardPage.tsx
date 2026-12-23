import { useNavigate } from 'react-router-dom'
import { CalendarDays, MessageCircle, Radio, Sparkles, Target, Trophy } from 'lucide-react'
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
    ? `Welcome back, ${user.name} — real-time scores, fan predictions, and live match telemetry.`
    : 'Real-time scores, fan predictions, and live match telemetry.'

  return (
    <PageContainer>
      <PageHeader
        title="Match Centre Overview"
        subtitle={subtitle}
        actions={
          <Button icon={<Radio className="size-4" aria-hidden />} onClick={() => navigate('/live')}>
            Open Live Match
          </Button>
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
          {/* Featured live match + recent updates */}
          <section className="grid grid-cols-1 items-stretch gap-gutter-lg lg:grid-cols-12">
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
          </section>

          {/* Feature navigation */}
          <section className="flex flex-col gap-gutter-md">
            <SectionHeader
              title="Explore Krikbuzz Live"
              subtitle="Jump directly to any live experience"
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
              description="The live demo match is featured above. New fixtures will appear here when the schedule is published."
            />
          </section>
        </>
      ) : null}
    </PageContainer>
  )
}
