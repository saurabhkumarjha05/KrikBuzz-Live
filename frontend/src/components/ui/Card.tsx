import type { HTMLAttributes, ReactNode } from 'react'

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Elevated variant adds the restrained ambient shadow used on hero cards. */
  elevated?: boolean
  /** Interactive variant adds hover affordance for clickable cards. */
  interactive?: boolean
  children: ReactNode
}

export function Card({
  elevated = false,
  interactive = false,
  className = '',
  children,
  ...props
}: CardProps) {
  return (
    <div
      className={`rounded-xl border border-outline-variant bg-surface-container shadow-card ${
        elevated ? 'shadow-elevated' : ''
      } ${
        interactive
          ? 'transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-lift'
          : ''
      } ${className}`}
      {...props}
    >
      {children}
    </div>
  )
}
