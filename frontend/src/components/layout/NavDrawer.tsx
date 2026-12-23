import { useEffect, useRef } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import {
  Home,
  Radio,
  Target,
  Trophy,
  MessageCircle,
  Sparkles,
  User,
  ShieldCheck,
  LogOut,
  X,
  LogIn,
  UserPlus,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { Avatar } from '../ui/Avatar'
import { Badge } from '../ui/Badge'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
  adminOnly?: boolean
}

const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/live', label: 'Live Matches', icon: Radio },
  { to: '/predictions', label: 'Predictions', icon: Target },
  { to: '/leaderboard', label: 'Leaderboard', icon: Trophy },
  { to: '/chat', label: 'Fan Chat', icon: MessageCircle },
  { to: '/ask', label: 'Ask the Match', icon: Sparkles },
  { to: '/profile', label: 'My Profile', icon: User },
  { to: '/admin', label: 'Admin Dashboard', icon: ShieldCheck, adminOnly: true },
]

const FOCUSABLE =
  'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])'

interface NavDrawerProps {
  open: boolean
  onClose: () => void
}

/**
 * Mobile navigation drawer — account header, full destination list,
 * role-aware admin entry and auth footer. Closes on backdrop, Escape,
 * navigation, and traps Tab focus while open. Body scroll is locked.
 */
export function NavDrawer({ open, onClose }: NavDrawerProps) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const panelRef = useRef<HTMLElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)

  // Scroll lock + initial focus + Escape while open.
  useEffect(() => {
    if (!open) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
        return
      }
      if (e.key !== 'Tab' || !panelRef.current) return
      const focusables = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
      if (focusables.length === 0) return
      const first = focusables[0]!
      const last = focusables[focusables.length - 1]!
      const active = document.activeElement
      if (e.shiftKey && (active === first || !panelRef.current.contains(active))) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && (active === last || !panelRef.current.contains(active))) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onClose])

  if (!open) return null

  const handleLogout = () => {
    onClose()
    logout()
    navigate('/', { replace: true })
  }

  const itemClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 rounded-lg px-3 py-2.5 font-label text-label-lg transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary ${
      isActive
        ? 'bg-primary-container text-on-primary-container'
        : 'text-on-surface hover:bg-surface-container'
    }`

  return (
    <div className="fixed inset-0 z-50 lg:hidden">
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close navigation menu"
        onClick={onClose}
        className="absolute inset-0 h-full w-full cursor-default bg-black/40"
      />

      {/* Panel */}
      <aside
        id="nav-drawer"
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Navigation menu"
        className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-outline-variant bg-surface shadow-elevated"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-outline-variant px-gutter-md py-3">
          <span className="flex items-center gap-2 font-headline text-title-md text-on-surface">
            <span className="flex size-7 items-center justify-center rounded-lg bg-linear-to-br from-primary to-secondary font-headline text-label-lg font-bold text-on-primary shadow-card">
              K
            </span>
            Krikbuzz Live
          </span>
          <button
            ref={closeRef}
            type="button"
            aria-label="Close navigation menu"
            onClick={onClose}
            className="inline-flex size-10 items-center justify-center rounded text-on-surface-variant transition-colors hover:bg-surface-container hover:text-on-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>

        {/* Account header — authenticated users only */}
        {user && (
          <Link
            to="/profile"
            onClick={onClose}
            className="flex items-center gap-3 border-b border-outline-variant bg-surface-container-low px-gutter-md py-3 transition-colors hover:bg-surface-container focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
          >
            <Avatar name={user.name} size="md" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-label text-label-md text-on-surface">
                {user.name}
              </span>
              <span className="block truncate font-body text-body-sm text-on-surface-variant">
                {user.email}
              </span>
            </span>
            <Badge tone={user.role === 'ADMIN' ? 'warning' : 'primary'}>{user.role}</Badge>
          </Link>
        )}

        {/* Destinations */}
        <nav aria-label="Drawer navigation" className="flex-1 overflow-y-auto p-gutter-sm">
          <ul className="flex flex-col gap-0.5">
            {NAV_ITEMS.filter((i) => !i.adminOnly || user?.role === 'ADMIN').map((item) => {
              const Icon = item.icon
              return (
                <li key={item.to}>
                  <NavLink to={item.to} end={item.end} onClick={onClose} className={itemClass}>
                    <Icon className="size-5 shrink-0 text-on-surface-variant" aria-hidden />
                    {item.label}
                  </NavLink>
                </li>
              )
            })}
          </ul>
        </nav>

        {/* Footer — auth actions */}
        <div className="border-t border-outline-variant p-gutter-md">
          {user ? (
            <button
              type="button"
              onClick={handleLogout}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-outline-variant bg-surface-container px-4 py-2.5 font-label text-label-lg text-on-surface transition-all duration-150 hover:border-primary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <LogOut className="size-4" aria-hidden />
              Log out
            </button>
          ) : (
            <div className="flex flex-col gap-2">
              <Link
                to="/login?tab=login"
                onClick={onClose}
                className="flex items-center justify-center gap-2 rounded-lg bg-linear-to-br from-primary to-secondary px-4 py-2.5 font-label text-label-lg text-on-primary shadow-card transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <LogIn className="size-4" aria-hidden />
                Sign In
              </Link>
              <Link
                to="/login"
                onClick={onClose}
                className="flex items-center justify-center gap-2 rounded-lg border border-outline-variant bg-surface-container px-4 py-2.5 font-label text-label-lg text-on-surface transition-all duration-150 hover:border-primary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <UserPlus className="size-4" aria-hidden />
                Create Account
              </Link>
            </div>
          )}
        </div>
      </aside>
    </div>
  )
}
