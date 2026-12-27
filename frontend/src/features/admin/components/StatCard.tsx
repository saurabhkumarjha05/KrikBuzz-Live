interface StatCardProps {
  label: string
  value: string
  sub?: string
  tone?: 'default' | 'primary' | 'success' | 'warning' | 'error'
}

const valueTones = {
  default: 'text-on-surface',
  primary: 'text-primary',
  success: 'text-success',
  warning: 'text-warning',
  error: 'text-error',
} as const

export function StatCard({ label, value, sub, tone = 'default' }: StatCardProps) {
  return (
    <article className="flex min-w-0 flex-col gap-1 rounded-xl border border-outline-variant bg-surface-container p-gutter-md shadow-card">
      <span className="font-label text-label-sm uppercase text-on-surface-variant">{label}</span>
      <span className={`break-words font-headline text-headline-md tabular-nums ${valueTones[tone]}`}>
        {value}
      </span>
      {sub && <span className="font-mono text-mono-sm tabular-nums text-on-surface-variant">{sub}</span>}
    </article>
  )
}
