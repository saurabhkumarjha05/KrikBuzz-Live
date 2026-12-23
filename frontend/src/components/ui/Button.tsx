import { Loader2 } from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'accent' | 'ghost' | 'danger'
  size?: 'sm' | 'md' | 'lg'
  icon?: ReactNode
  /** Shows a spinner, disables interaction, sets aria-busy. */
  loading?: boolean
  children: ReactNode
}

const variants = {
  primary:
    'bg-linear-to-br from-primary to-secondary text-on-primary shadow-card hover:-translate-y-0.5 hover:shadow-lift focus-visible:ring-primary',
  secondary:
    'bg-surface-container-lowest text-primary border border-primary/50 hover:border-primary hover:bg-primary-container focus-visible:ring-primary',
  outline:
    'bg-surface-container-lowest text-on-surface border border-outline-variant hover:border-primary hover:text-primary focus-visible:ring-primary',
  accent:
    'bg-linear-to-r from-amber-500 to-accent text-on-accent shadow-gold hover:-translate-y-0.5 hover:brightness-110 focus-visible:ring-accent',
  ghost:
    'bg-transparent text-on-surface-variant hover:bg-surface-container hover:text-on-surface focus-visible:ring-outline',
  danger:
    'bg-error-container text-on-error-container border border-error hover:bg-error hover:text-on-error hover:-translate-y-0.5 focus-visible:ring-error',
} as const

const sizes = {
  sm: 'h-8 px-3 text-label-md rounded-md gap-1.5',
  md: 'h-10 px-4 text-label-lg rounded-lg gap-2',
  lg: 'h-12 px-6 text-body-lg rounded-lg gap-2',
} as const

export function Button({
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  className = '',
  children,
  type = 'button',
  disabled,
  ...props
}: ButtonProps) {
  const isDisabled = disabled || loading
  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center font-label font-semibold transition-all duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-0 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:shadow-none ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {loading ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : (
        icon
      )}
      {children}
    </button>
  )
}
