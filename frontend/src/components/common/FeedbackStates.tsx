import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

interface StatePanelProps {
  icon: LucideIcon
  title: string
  description?: string
  action?: ReactNode
  tone?: 'neutral' | 'warning' | 'error'
}

const tones = {
  neutral: 'border-outline-variant bg-surface-container text-on-surface-variant',
  warning: 'border-warning bg-warning-container text-on-warning-container',
  error: 'border-error bg-error-container text-on-error-container',
} as const

function StatePanel({ icon: Icon, title, description, action, tone = 'neutral' }: StatePanelProps) {
  return (
    <div
      role="status"
      className={`flex flex-col items-center gap-2 rounded-xl border px-gutter-lg py-gutter-xl text-center shadow-card ${tones[tone]}`}
    >
      <span className="mb-1 flex size-12 items-center justify-center rounded-full border border-current/15 bg-white/80 shadow-card">
        <Icon className="size-6" aria-hidden />
      </span>
      <p className="font-headline text-headline-sm">{title}</p>
      {description && <p className="max-w-md font-body text-body-sm opacity-90">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

export function EmptyState(props: Omit<StatePanelProps, 'tone'>) {
  return <StatePanel tone="neutral" {...props} />
}

export function ErrorState(props: Omit<StatePanelProps, 'tone'>) {
  return <StatePanel tone="error" {...props} />
}
