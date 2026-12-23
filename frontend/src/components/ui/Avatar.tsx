import { initialsOf } from '../../utils/initials'

interface AvatarProps {
  /** Display name — initials are derived from the first and last word. */
  name: string
  size?: 'sm' | 'md' | 'lg' | 'xl'
  className?: string
}

const sizes = {
  sm: 'size-7 text-label-md',
  md: 'size-9 text-label-md',
  lg: 'size-12 text-title-md',
  xl: 'size-20 text-headline-md',
} as const

/** Initials avatar — primary-container styling per the Stitch reference. */
export function Avatar({ name, size = 'md', className = '' }: AvatarProps) {
  return (
    <span
      role="img"
      aria-label={name}
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-primary-container font-label font-semibold text-on-primary-container ${sizes[size]} ${className}`}
    >
      {initialsOf(name)}
    </span>
  )
}
