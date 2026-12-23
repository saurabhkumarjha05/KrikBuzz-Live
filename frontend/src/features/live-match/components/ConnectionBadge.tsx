import { Wifi, WifiOff, Loader2 } from 'lucide-react'
import type { ConnectionState } from '../useLiveMatch'

const config: Record<ConnectionState, { label: string; className: string; icon: 'live' | 'warn' | 'off' | 'spin' }> = {
  connected: {
    label: 'Live',
    className: 'border-primary bg-primary-container text-on-primary-container',
    icon: 'live',
  },
  connecting: {
    label: 'Connecting…',
    className: 'border-outline-variant bg-surface-container-high text-on-surface-variant',
    icon: 'spin',
  },
  reconnecting: {
    label: 'Reconnecting…',
    className: 'border-warning bg-warning-container text-on-warning-container',
    icon: 'warn',
  },
  disconnected: {
    label: 'Disconnected',
    className: 'border-error bg-error-container text-on-error-container',
    icon: 'off',
  },
}

export function ConnectionBadge({ state }: { state: ConnectionState }) {
  const c = config[state]
  return (
    <span
      role="status"
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-label text-label-sm uppercase tracking-wider ${c.className}`}
    >
      {c.icon === 'live' && <span className="size-1.5 rounded-full bg-primary" aria-hidden />}
      {c.icon === 'warn' && <Wifi className="size-3.5 motion-safe:animate-pulse" aria-hidden />}
      {c.icon === 'off' && <WifiOff className="size-3.5" aria-hidden />}
      {c.icon === 'spin' && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
      {c.label}
    </span>
  )
}
