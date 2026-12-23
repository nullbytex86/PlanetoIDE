import type { LucideIcon } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { cx } from '../../components/ui/cx'

interface PopoverProps {
  readonly label: string
  readonly icon: LucideIcon
  /** Shown next to the label, e.g. a selection count. */
  readonly count?: number
  /** The panel takes the width of the nearest positioned ancestor instead of its own. */
  readonly fill?: boolean
  readonly children: (close: () => void) => ReactNode
}

/** Disclosure button with a floating panel; closes on Escape, outside click or focus leaving. */
export function Popover({ label, icon: Icon, count, fill = false, children }: PopoverProps) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null)
  const panelId = useId()

  const close = () => {
    setOpen(false)
    trigger?.focus()
  }

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false)
    }
    window.addEventListener('pointerdown', handlePointerDown)
    return () => window.removeEventListener('pointerdown', handlePointerDown)
  }, [open])

  return (
    <div
      ref={root}
      className={cx('min-w-0', !fill && 'relative')}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return
        event.preventDefault()
        close()
      }}
      onBlur={(event) => {
        const next = event.relatedTarget
        if (next instanceof Node && !event.currentTarget.contains(next)) setOpen(false)
      }}
    >
      <button
        ref={setTrigger}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(!open)}
        className="h-control border-line bg-control text-label text-fg hover:bg-hover active:bg-pressed flex max-w-full items-center gap-1.5 rounded-sm border px-1.5"
      >
        <Icon aria-hidden="true" className="size-icon-sm shrink-0" strokeWidth={1.75} />
        <span className="truncate">{label}</span>
        {count !== undefined && count > 0 && (
          <span className="text-accent-purple-soft">{count}</span>
        )}
      </button>
      {open && (
        <div
          id={panelId}
          role="group"
          aria-label={label}
          className={cx(
            'motion-pop z-popover border-line-strong bg-popover shadow-popover absolute top-full left-0 mt-1 flex max-h-56 flex-col gap-1 overflow-auto rounded-md border p-2',
            fill ? 'right-0' : 'w-64',
          )}
        >
          {children(close)}
        </div>
      )}
    </div>
  )
}
