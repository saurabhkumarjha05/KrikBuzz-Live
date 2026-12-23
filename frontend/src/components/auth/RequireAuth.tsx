import type { ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { Lock } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import type { Role } from '../../types'
import { PageContainer } from '../common/PageContainer'

interface RequireAuthProps {
  children: ReactNode
  /** Restrict to these roles. Omit to allow any authenticated user. */
  roles?: Role[]
}

/**
 * Route guard. Guests are redirected to /login with the intended destination
 * preserved in location state. Authenticated users lacking the required role
 * see an access-denied panel — the backend still enforces authorization.
 */
export function RequireAuth({ children, roles }: RequireAuthProps) {
  const { user } = useAuth()
  const location = useLocation()

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  if (roles && !roles.includes(user.role)) {
    return <AccessDenied />
  }

  return <>{children}</>
}

export function AccessDenied() {
  return (
    <PageContainer className="items-center justify-center">
      <div
        role="alert"
        className="flex w-full max-w-md flex-col items-center gap-3 rounded-lg border border-outline-variant bg-surface-container px-gutter-lg py-gutter-xl text-center"
      >
        <span className="flex size-12 items-center justify-center rounded-lg bg-error-container text-on-error-container">
          <Lock className="size-6" aria-hidden />
        </span>
        <h1 className="font-headline text-headline-sm text-on-surface">Access restricted</h1>
        <p className="font-body text-body-sm text-on-surface-variant">
          This area requires administrator privileges. If you believe this is a mistake, contact the match
          organiser.
        </p>
        <Link
          to="/"
          className="mt-2 inline-flex h-10 items-center justify-center rounded bg-surface-container-high px-4 font-label text-label-lg text-on-surface transition-colors duration-100 hover:border-primary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          Back to Home
        </Link>
      </div>
    </PageContainer>
  )
}
