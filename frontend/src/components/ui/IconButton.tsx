import type { ButtonHTMLAttributes } from 'react'
import type { LucideIcon } from 'lucide-react'

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: LucideIcon
  /** Required — icon-only buttons must be labelled for assistive tech. */
  label: string
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'sm' | 'md' | 'lg'
}

const variants = {
  primary:
    'bg-linear-to-br from-primary to-secondary text-on-primary shadow-card hover:-translate-y-0.5 hover:shadow-lift focus-visible:ring-primary',
  secondary:
    'bg-surface-container-lowest text-primary border border-primary/50 hover:border-primary hover:bg-primary-container focus-visible:ring-primary',
  ghost:
    'bg-transparent text-on-surface-variant hover:bg-surface-container hover:text-on-surface focus-visible:ring-outline',
  danger:
    'bg-error-container text-on-error-container border border-error hover:bg-error hover:text-on-error focus-visible:ring-error',
} as const

const sizes = {
  sm: 'size-8 rounded-md',
  md: 'size-10 rounded-lg',
  lg: 'size-12 rounded-xl',
} as const

export function IconButton({
  icon: Icon,
  label,
  variant = 'ghost',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`inline-flex items-center justify-center transition-all duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      <Icon className="size-5" aria-hidden />
    </button>
  )
}
