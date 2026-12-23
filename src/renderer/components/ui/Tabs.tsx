import { useRef, type KeyboardEvent } from 'react'
import { cx } from './cx'

export interface TabItem<Id extends string> {
  readonly id: Id
  readonly label: string
}

interface TabListProps<Id extends string> {
  readonly label: string
  readonly items: readonly TabItem<Id>[]
  readonly activeId: Id
  readonly onSelect: (id: Id) => void
  /** Prefix of the ids linking each tab to its panel, see `tabId` and `tabPanelId`. */
  readonly idPrefix: string
}

export const tabId = (prefix: string, id: string): string => `${prefix}-tab-${id}`
export const tabPanelId = (prefix: string, id: string): string => `${prefix}-tabpanel-${id}`

/** Horizontal tab list with automatic activation: arrows, Home and End move and select. */
export function TabList<Id extends string>(props: TabListProps<Id>) {
  const { label, items, activeId, onSelect, idPrefix } = props
  const listRef = useRef<HTMLDivElement>(null)

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = items.findIndex((item) => item.id === activeId)
    const targets: Record<string, number> = {
      ArrowLeft: (index - 1 + items.length) % items.length,
      ArrowRight: (index + 1) % items.length,
      Home: 0,
      End: items.length - 1,
    }
    const next = items[targets[event.key] ?? -1]
    if (!next) return
    event.preventDefault()
    onSelect(next.id)
    listRef.current?.querySelector<HTMLElement>(`#${tabId(idPrefix, next.id)}`)?.focus()
  }

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={label}
      onKeyDown={handleKeyDown}
      className="flex h-full min-w-0 items-stretch overflow-x-auto [scrollbar-width:none]"
    >
      {items.map((item) => {
        const selected = item.id === activeId
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={tabId(idPrefix, item.id)}
            aria-selected={selected}
            aria-controls={tabPanelId(idPrefix, item.id)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(item.id)}
            className={cx(
              'text-body hover:bg-hover focus-visible:shadow-focus-inset shrink-0 border-b-2 px-3 whitespace-nowrap outline-none',
              selected
                ? 'border-accent-purple text-fg font-semibold'
                : 'text-fg-secondary border-transparent',
            )}
          >
            {item.label}
          </button>
        )
      })}
    </div>
  )
}
