import { useId, type InputHTMLAttributes, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  icon?: LucideIcon
  /** Trailing adornment (e.g. password visibility toggle). */
  trailing?: ReactNode
  error?: string
  hint?: string
}

/** Text input matching the Stitch input-field patterns (label + optional
 *  leading icon + error/hint messaging with aria wiring). */
export function Input({ label, icon: Icon, trailing, error, hint, id, className = '', ...props }: InputProps) {
  const autoId = useId()
  const inputId = id ?? autoId
  const describedBy = [error ? `${inputId}-error` : null, hint ? `${inputId}-hint` : null]
    .filter(Boolean)
    .join(' ') || undefined

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      {label && (
        <label htmlFor={inputId} className="font-label text-label-md text-on-surface">
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        {Icon && (
          <Icon
            className="pointer-events-none absolute left-3.5 size-4.5 text-on-surface-variant"
            aria-hidden
          />
        )}
        <input
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={`w-full rounded-lg border bg-surface-container-lowest px-3.5 py-2.5 font-body text-body-md text-on-surface shadow-card placeholder:text-on-surface-variant transition-all duration-150 focus:outline-none focus:ring-2 ${
            Icon ? 'pl-10' : ''
          } ${trailing ? 'pr-10' : ''} ${
            error
              ? 'border-error focus:border-error focus:ring-error'
              : 'border-outline-variant focus:border-primary focus:ring-primary'
          }`}
          {...props}
        />
        {trailing && <div className="absolute right-2 flex items-center">{trailing}</div>}
      </div>
      {error && (
        <p id={`${inputId}-error`} role="alert" className="font-body text-body-sm text-on-error-container">
          {error}
        </p>
      )}
      {!error && hint && (
        <p id={`${inputId}-hint`} className="font-body text-body-sm text-on-surface-variant">
          {hint}
        </p>
      )}
    </div>
  )
}
