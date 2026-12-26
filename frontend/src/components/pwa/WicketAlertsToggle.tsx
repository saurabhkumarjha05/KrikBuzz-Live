import { useCallback, useEffect, useState } from 'react'
import { Bell, BellOff, BellRing } from 'lucide-react'
import { Button } from '../ui/Button'
import api from '../../lib/api'

interface VapidInfo {
  enabled: boolean
  publicKey?: string
}

type State = 'checking' | 'unsupported' | 'denied' | 'off' | 'on' | 'busy'

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(b64)
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.ready
  return reg.pushManager.getSubscription()
}

/** Wicket push-alert toggle. Permission is requested ONLY on explicit click.
 *  Subscriptions are stored server-side; the VAPID private key never
 *  reaches the client. */
export function WicketAlertsToggle({ matchId }: { matchId?: string }) {
  const [state, setState] = useState<State>('checking')

  useEffect(() => {
    let alive = true
    void (async () => {
      if (
        !('serviceWorker' in navigator) ||
        !('PushManager' in window) ||
        !('Notification' in window)
      ) {
        if (alive) setState('unsupported')
        return
      }
      if (Notification.permission === 'denied') {
        if (alive) setState('denied')
        return
      }
      try {
        const { data } = await api.get<VapidInfo>('/push/vapid-key')
        if (!alive) return
        if (!data.enabled || !data.publicKey) {
          setState('unsupported')
          return
        }
        const sub = await currentSubscription()
        setState(sub ? 'on' : 'off')
      } catch {
        if (alive) setState('unsupported')
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  const enable = useCallback(async () => {
    setState('busy')
    try {
      const perm = await Notification.requestPermission()
      if (perm !== 'granted') {
        setState(perm === 'denied' ? 'denied' : 'off')
        return
      }
      const { data } = await api.get<VapidInfo>('/push/vapid-key')
      if (!data.enabled || !data.publicKey) {
        setState('unsupported')
        return
      }
      const reg = await navigator.serviceWorker.ready
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(data.publicKey) as BufferSource,
        }))
      const json = sub.toJSON()
      await api.post('/push/subscribe', {
        endpoint: sub.endpoint,
        keys: json.keys,
        matchId,
      })
      setState('on')
    } catch {
      setState('off')
    }
  }, [matchId])

  const disable = useCallback(async () => {
    setState('busy')
    try {
      const sub = await currentSubscription()
      if (sub) {
        await api.delete('/push/subscribe', { data: { endpoint: sub.endpoint } })
        await sub.unsubscribe()
      }
      setState('off')
    } catch {
      setState('off')
    }
  }, [])

  if (state === 'checking') return null
  if (state === 'unsupported') {
    return (
      <p className="font-body text-body-sm text-on-surface-variant">
        Wicket alerts need a supported browser and the app installed or in a secure context.
      </p>
    )
  }
  if (state === 'denied') {
    return (
      <p className="font-body text-body-sm text-on-surface-variant">
        Notifications are blocked in your browser settings — enable them there to get wicket alerts.
      </p>
    )
  }

  const on = state === 'on'
  const busy = state === 'busy'
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        {on ? (
          <BellRing className="size-4 text-primary" aria-hidden />
        ) : (
          <Bell className="size-4 text-on-surface-variant" aria-hidden />
        )}
        <span className="font-body text-body-sm text-on-surface">
          {on ? 'Wicket alerts on' : 'Get wicket alerts'}
        </span>
      </div>
      <Button
        variant={on ? 'secondary' : 'primary'}
        size="sm"
        disabled={busy}
        onClick={() => void (on ? disable() : enable())}
        aria-pressed={on}
      >
        {busy ? '…' : on ? (
          <>
            <BellOff className="size-4" aria-hidden /> Turn off
          </>
        ) : (
          <>
            <Bell className="size-4" aria-hidden /> Enable
          </>
        )}
      </Button>
    </div>
  )
}
