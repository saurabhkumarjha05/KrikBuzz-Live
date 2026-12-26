import { useEffect, useRef, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  Home,
  LogOut,
  Menu,
  MessageCircle,
  Radio,
  ShieldCheck,
  Sparkles,
  Target,
  Trophy,
  User,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { Avatar } from '../ui/Avatar'
import { NavDrawer } from './NavDrawer'

interface NavDestination {
  to: string
  label: string
  /** Short label used in the mobile bottom bar. */
  shortLabel: string
  icon: LucideIcon
  end?: boolean
}

const destinations: readonly NavDestination[] = [
  { to: '/', label: 'Home', shortLabel: 'Home', icon: Home, end: true },
  { to: '/live', label: 'Interactive Demo', shortLabel: 'Demo', icon: Radio },
  { to: '/predictions', label: 'Predictions', shortLabel: 'Predict', icon: Target },
  { to: '/leaderboard', label: 'Leaderboard', shortLabel: 'Ranks', icon: Trophy },
  { to: '/chat', label: 'Fan Chat', shortLabel: 'Chat', icon: MessageCircle },
  { to: '/ask', label: 'Ask the Match', shortLabel: 'Ask AI', icon: Sparkles },
]

/** Quick-access bottom bar — the fifth slot opens the full drawer. */
const bottomDestinations = destinations.slice(0, 4)

const desktopLinkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-lg px-3 py-2 font-label text-label-lg transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
    isActive
      ? 'bg-primary-container text-on-primary-container shadow-card'
      : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
  }`

const mobileLinkClass = ({ isActive }: { isActive: boolean }) =>
  `flex flex-1 flex-col items-center gap-0.5 py-1.5 font-label text-label-sm transition-colors duration-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${
    isActive ? 'text-primary' : 'text-on-surface-variant'
  }`

const drawerLinkClass = ({ isActive }: { isActive: boolean }) =>
  `flex flex-1 flex-col items-center gap-0.5 py-1.5 font-label text-label-sm transition-colors duration-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${
    isActive ? 'text-primary' : 'text-on-surface-variant'
  }`

function Brand() {
  return (
    <NavLink to="/" className="flex items-center gap-2.5 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
      <span className="flex size-8 items-center justify-center rounded-lg bg-linear-to-br from-primary to-secondary font-headline text-title-md font-bold text-on-primary shadow-card">
        K
      </span>
      <span className="flex flex-col">
        <span className="font-headline text-title-md leading-none text-on-surface">Krikbuzz Live</span>
        <span className="mt-0.5 hidden font-label text-label-sm leading-none text-on-surface-variant sm:inline">
          Every Ball. Every Fan. Every Moment.
        </span>
      </span>
    </NavLink>
  )
}

/** Avatar dropdown — profile link + logout. Closes on Escape/outside click. */
function UserMenu() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  if (!user) return null

  const handleLogout = () => {
    setOpen(false)
    logout()
    navigate('/', { replace: true })
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-full border border-outline-variant bg-surface-container py-1 pl-1 pr-3 transition-colors duration-100 hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <Avatar name={user.name} size="sm" />
        <span className="hidden flex-col text-left sm:flex">
          <span className="font-label text-label-md leading-none text-on-surface">{user.name}</span>
          <span className="mt-0.5 font-label text-label-sm uppercase leading-none text-on-surface-variant">
            {user.role === 'ADMIN' ? 'Admin' : 'Fan'}
          </span>
        </span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-48 overflow-hidden rounded-md border border-outline-variant bg-surface-container-lowest py-1 shadow-elevated"
        >
          <NavLink
            to="/profile"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 px-3 py-2 font-label text-label-md text-on-surface transition-colors duration-100 hover:bg-surface-container focus-visible:bg-surface-container focus-visible:outline-none"
          >
            <User className="size-4" aria-hidden /> Profile
          </NavLink>
          <button
            type="button"
            role="menuitem"
            onClick={handleLogout}
            className="flex w-full items-center gap-2 px-3 py-2 text-left font-label text-label-md text-on-surface transition-colors duration-100 hover:bg-surface-container focus-visible:bg-surface-container focus-visible:outline-none"
          >
            <LogOut className="size-4" aria-hidden /> Log out
          </button>
        </div>
      )}
    </div>
  )
}

export function MainNav() {
  const { user, isAuthenticated } = useAuth()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const location = useLocation()

  // Drawer always closes after navigation — state adjusted during render
  // (React's recommended pattern) rather than via an effect.
  const [prevPath, setPrevPath] = useState(location.pathname)
  if (prevPath !== location.pathname) {
    setPrevPath(location.pathname)
    setDrawerOpen(false)
  }

  const openDrawer = () => setDrawerOpen(true)
  const closeDrawer = () => setDrawerOpen(false)

  return (
    <>
      {/* Desktop top navigation — visible at lg and up */}
      <header className="sticky top-0 z-40 hidden border-b border-outline-variant/70 bg-surface/85 backdrop-blur-md lg:block">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-gutter-md px-4 sm:px-gutter-lg">
          <div className="flex items-center gap-gutter-lg">
            <Brand />
            <nav aria-label="Primary">
              <ul className="flex items-center gap-1">
                {destinations.map((d) => (
                  <li key={d.to}>
                    <NavLink to={d.to} end={d.end} className={desktopLinkClass}>
                      {d.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>
          </div>

          <div className="flex items-center gap-gutter-sm">
            {isAuthenticated && (
              <NavLink
                to="/profile"
                className="hidden items-center gap-1.5 rounded px-3 py-2 font-label text-label-lg text-on-surface-variant transition-colors duration-100 hover:bg-surface-container hover:text-on-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary xl:inline-flex"
              >
                <User className="size-4" aria-hidden />
                Profile
              </NavLink>
            )}
            {isAuthenticated && user?.role === 'ADMIN' && (
              <NavLink
                to="/admin"
                className="hidden items-center gap-1.5 rounded-lg border border-outline-variant bg-surface-container px-3 py-1.5 font-label text-label-md text-on-surface-variant transition-all duration-150 hover:border-primary hover:text-on-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:inline-flex"
              >
                <ShieldCheck className="size-4" aria-hidden />
                Admin
              </NavLink>
            )}
            {isAuthenticated ? (
              <UserMenu />
            ) : (
              <NavLink
                to="/login"
                className="inline-flex items-center rounded-lg bg-linear-to-br from-primary to-secondary px-4 py-2 font-label text-label-lg text-on-primary shadow-card transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Sign In
              </NavLink>
            )}
          </div>
        </div>
      </header>

      {/* Mobile top bar — hamburger + brand + account shortcut */}
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between gap-gutter-sm border-b border-outline-variant/70 bg-surface/85 px-gutter-md backdrop-blur-md lg:hidden">
        <div className="flex min-w-0 items-center gap-1">
          <button
            type="button"
            aria-label="Open navigation menu"
            aria-haspopup="dialog"
            aria-expanded={drawerOpen}
            aria-controls="nav-drawer"
            onClick={openDrawer}
            className="inline-flex size-10 shrink-0 items-center justify-center rounded text-on-surface transition-colors hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Menu className="size-6" aria-hidden />
          </button>
          <Brand />
        </div>
        {isAuthenticated ? (
          <NavLink
            to="/profile"
            aria-label="Open profile"
            className="shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Avatar name={user!.name} size="sm" />
          </NavLink>
        ) : (
          <NavLink
            to="/login"
            className="inline-flex shrink-0 items-center rounded-lg bg-linear-to-br from-primary to-secondary px-3.5 py-2 font-label text-label-md text-on-primary shadow-card transition-all duration-150 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Sign In
          </NavLink>
        )}
      </header>

      {/* Mobile bottom navigation — quick access + More opens the drawer */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-outline-variant/70 bg-surface/90 px-2 py-1.5 backdrop-blur-md lg:hidden"
      >
        <ul className="grid grid-cols-5 gap-1">
          {bottomDestinations.map((d) => {
            const Icon = d.icon
            return (
              <li key={d.to} className="flex">
                <NavLink to={d.to} end={d.end} className={mobileLinkClass}>
                  <Icon className="size-5" aria-hidden />
                  <span>{d.shortLabel}</span>
                </NavLink>
              </li>
            )
          })}
          <li className="flex">
            <button
              type="button"
              aria-label="More navigation options"
              aria-haspopup="dialog"
              aria-expanded={drawerOpen}
              onClick={openDrawer}
              className={drawerLinkClass({ isActive: drawerOpen })}
            >
              <Menu className="size-5" aria-hidden />
              <span>More</span>
            </button>
          </li>
        </ul>
      </nav>

      <NavDrawer open={drawerOpen} onClose={closeDrawer} />
    </>
  )
}
