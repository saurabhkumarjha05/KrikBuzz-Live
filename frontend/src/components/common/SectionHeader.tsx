import type { ReactNode } from 'react'

interface SectionHeaderProps {
  title: ReactNode
  subtitle?: ReactNode
  action?: ReactNode
  className?: string
}

/** Section title row — headline-sm title with optional subtitle and trailing action. */
export function SectionHeader({ title, subtitle, action, className = '' }: SectionHeaderProps) {
  return (
    <div className={`flex flex-wrap items-center justify-between gap-gutter-sm ${className}`}>
      <div className="min-w-0">
        <h2 className="font-headline text-headline-sm text-on-surface">{title}</h2>
        {subtitle && (
          <p className="mt-0.5 font-body text-body-sm text-on-surface-variant">{subtitle}</p>
        )}
      </div>
      {action}
    </div>
  )
}
