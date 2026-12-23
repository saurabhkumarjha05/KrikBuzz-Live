import type { ReactNode } from 'react'
import { PageContainer } from './PageContainer'
import { PageHeader } from './PageHeader'

interface ScreenPlaceholderProps {
  title: string
  description: string
  reference: string
  children?: ReactNode
}

export function ScreenPlaceholder({ title, description, reference, children }: ScreenPlaceholderProps) {
  return (
    <PageContainer>
      <PageHeader title={title} subtitle={description} />
      <div className="rounded-lg border border-outline-variant bg-surface-container p-6">
        <p className="font-body text-body-md text-on-surface-variant">
          Screen scaffold — visual implementation pending, based on{' '}
          <code className="font-mono text-mono-sm text-on-surface">design-reference/{reference}</code>.
        </p>
        {children}
      </div>
    </PageContainer>
  )
}
