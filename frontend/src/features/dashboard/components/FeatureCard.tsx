import { Link } from 'react-router-dom'
import { ArrowUpRight, type LucideIcon } from 'lucide-react'

interface FeatureCardProps {
  to: string
  icon: LucideIcon
  title: string
  description: string
}

/** Interactive navigation card — links to a feature area. */
export function FeatureCard({ to, icon: Icon, title, description }: FeatureCardProps) {
  return (
    <Link
      to={to}
      className="group flex h-full flex-col justify-between gap-gutter-sm rounded-xl border border-outline-variant bg-surface-container p-gutter-md shadow-card transition-all duration-200 ease-out hover:-translate-y-1 hover:border-primary/60 hover:shadow-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <div className="flex items-center justify-between">
        <span className="flex size-10 items-center justify-center rounded-lg bg-primary-container text-primary transition-colors duration-200 group-hover:bg-primary group-hover:text-on-primary">
          <Icon className="size-5" aria-hidden />
        </span>
        <ArrowUpRight className="size-4 text-on-surface-variant transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary" aria-hidden />
      </div>
      <div>
        <h3 className="font-title text-title-md text-on-surface">{title}</h3>
        <p className="mt-1 font-body text-body-sm text-on-surface-variant">{description}</p>
      </div>
    </Link>
  )
}
