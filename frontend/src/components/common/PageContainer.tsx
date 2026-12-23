import type { ReactNode } from 'react'

interface PageContainerProps {
  children: ReactNode
  className?: string
}

/**
 * Standard page wrapper matching the Stitch main-content shell:
 * centered max-w-7xl column with gutter padding and bottom clearance for
 * the fixed mobile bottom navigation (pb-24 ≈ 96px > 56px nav).
 */
export function PageContainer({ children, className = '' }: PageContainerProps) {
  return (
    <div
      className={`mx-auto flex w-full max-w-7xl flex-col gap-gutter-lg px-4 py-gutter-lg pb-24 sm:px-gutter-lg lg:pb-gutter-xl ${className}`}
    >
      {children}
    </div>
  )
}
