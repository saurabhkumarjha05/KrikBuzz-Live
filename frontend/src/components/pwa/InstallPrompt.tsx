import { useEffect, useState } from 'react'
import { Download, Share, X } from 'lucide-react'
import { Button } from '../ui/Button'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const DISMISS_KEY = 'kb:install-dismissed'

function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as { standalone?: boolean }).standalone === true
  )
}

function isIOS(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent)
}

/** Installable-PWA prompt. Captures beforeinstallprompt where supported and
 *  falls back to manual instructions (iOS Safari has no install event). */
export function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null)
  const [visible, setVisible] = useState(false)
  const [manual, setManual] = useState(false)

  useEffect(() => {
    if (isStandalone() || localStorage.getItem(DISMISS_KEY)) return

    const onPrompt = (e: Event) => {
      e.preventDefault()
      setDeferred(e as BeforeInstallPromptEvent)
      setVisible(true)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)

    // iOS Safari never fires beforeinstallprompt — show manual steps instead.
    if (isIOS() && !localStorage.getItem(DISMISS_KEY + ':ios-shown')) {
      const t = setTimeout(() => {
        setManual(true)
        setVisible(true)
        localStorage.setItem(DISMISS_KEY + ':ios-shown', '1')
      }, 4000)
      return () => {
        clearTimeout(t)
        window.removeEventListener('beforeinstallprompt', onPrompt)
      }
    }
    return () => window.removeEventListener('beforeinstallprompt', onPrompt)
  }, [])

  if (!visible) return null

  const dismiss = () => {
    setVisible(false)
    localStorage.setItem(DISMISS_KEY, '1')
  }

  const install = async () => {
    if (!deferred) return
    await deferred.prompt()
    await deferred.userChoice
    setDeferred(null)
    setVisible(false)
  }

  return (
    <div
      role="dialog"
      aria-label="Install Krikbuzz Live"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-md rounded-2xl border border-outline-variant bg-surface-container-lowest p-4 shadow-card"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <img src="/icon-192.png" alt="" className="size-10 rounded-xl" />
          <div>
            <p className="font-headline text-body-md font-bold text-on-surface">Install Krikbuzz Live</p>
            <p className="font-body text-body-sm text-on-surface-variant">
              {manual
                ? 'Tap Share, then "Add to Home Screen".'
                : 'Get the app experience with live scores and alerts.'}
            </p>
          </div>
        </div>
        <button
          onClick={dismiss}
          aria-label="Dismiss install prompt"
          className="rounded-md p-1 text-on-surface-variant hover:bg-surface-container"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
      <div className="mt-3 flex items-center gap-2">
        {manual ? (
          <Share className="size-4 text-primary" aria-hidden />
        ) : (
          <Button size="sm" onClick={() => void install()}>
            <Download className="size-4" aria-hidden />
            Install
          </Button>
        )}
        <Button variant="secondary" size="sm" onClick={dismiss}>
          Not now
        </Button>
      </div>
    </div>
  )
}
