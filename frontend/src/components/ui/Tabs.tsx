import {
  createContext,
  useCallback,
  useContext,
  useId,
  useRef,
  useState,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import type { LucideIcon } from 'lucide-react'

export interface TabItem {
  id: string
  label: ReactNode
  icon?: LucideIcon
}

interface TabsContextValue {
  activeId: string
  baseId: string
  select: (id: string) => void
  register: (id: string, el: HTMLButtonElement | null) => void
  items: TabItem[]
}

const TabsContext = createContext<TabsContextValue | null>(null)

function useTabsContext(): TabsContextValue {
  const ctx = useContext(TabsContext)
  if (!ctx) throw new Error('TabsPanel must be used inside <Tabs>')
  return ctx
}

interface TabsProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'onChange'> {
  tabs: TabItem[]
  value?: string
  defaultValue?: string
  onChange?: (id: string) => void
  children: ReactNode
}

/**
 * Accessible horizontal tabs matching the Stitch `tabs-horizontal` pattern.
 * Automatic activation: arrow keys move focus and select. Panels are rendered
 * with <TabsPanel> children which receive role/aria wiring automatically.
 */
export function Tabs({
  tabs,
  value,
  defaultValue,
  onChange,
  className = '',
  children,
  'aria-label': ariaLabel,
  ...props
}: TabsProps) {
  const baseId = useId()
  const [internal, setInternal] = useState(defaultValue ?? tabs[0]?.id ?? '')
  const activeId = value ?? internal
  const buttons = useRef(new Map<string, HTMLButtonElement>())

  const select = useCallback(
    (id: string) => {
      if (value === undefined) setInternal(id)
      onChange?.(id)
    },
    [value, onChange],
  )

  const register = useCallback((id: string, el: HTMLButtonElement | null) => {
    if (el) buttons.current.set(id, el)
    else buttons.current.delete(id)
  }, [])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const idx = tabs.findIndex((t) => t.id === activeId)
    if (idx === -1) return
    let next = -1
    if (e.key === 'ArrowRight') next = (idx + 1) % tabs.length
    else if (e.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = tabs.length - 1
    if (next === -1) return
    e.preventDefault()
    const target = tabs[next]
    select(target.id)
    buttons.current.get(target.id)?.focus()
  }

  return (
    <TabsContext.Provider value={{ activeId, baseId, select, register, items: tabs }}>
      <div className={className} {...props}>
        <div
          role="tablist"
          aria-label={ariaLabel}
          onKeyDown={onKeyDown}
          className="flex w-full gap-1 overflow-x-auto rounded-xl border border-outline-variant bg-surface-container-lowest p-1.5 shadow-card sm:inline-flex sm:w-fit"
        >
          {tabs.map((tab) => {
            const active = tab.id === activeId
            const Icon = tab.icon
            return (
              <button
                key={tab.id}
                ref={(el) => register(tab.id, el)}
                role="tab"
                id={`${baseId}-tab-${tab.id}`}
                aria-selected={active}
                aria-controls={`${baseId}-panel-${tab.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => select(tab.id)}
                className={`flex max-sm:flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-4 py-2 font-label text-label-lg transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary sm:justify-start ${
                  active
                    ? 'bg-linear-to-br from-primary to-secondary text-on-primary shadow-card'
                    : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                }`}
              >
                {Icon && <Icon className="size-4" aria-hidden />}
                {tab.label}
              </button>
            )
          })}
        </div>
        {children}
      </div>
    </TabsContext.Provider>
  )
}

interface TabsPanelProps extends HTMLAttributes<HTMLDivElement> {
  value: string
  children: ReactNode
}

export function TabsPanel({ value, className = '', children, ...props }: TabsPanelProps) {
  const { activeId, baseId } = useTabsContext()
  const active = value === activeId
  return (
    <div
      role="tabpanel"
      id={`${baseId}-panel-${value}`}
      aria-labelledby={`${baseId}-tab-${value}`}
      hidden={!active}
      tabIndex={0}
      className={`focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${className}`}
      {...props}
    >
      {children}
    </div>
  )
}
