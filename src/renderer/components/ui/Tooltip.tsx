import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export type TooltipSide = 'top' | 'right' | 'bottom'

interface TooltipProps {
  /** Visual hint only: the trigger must carry its own accessible name. */
  readonly text: string
  readonly side?: TooltipSide
  readonly children: ReactNode
}

const GAP = 6
const HOVER_DELAY = 350

function place(element: HTMLElement, anchor: DOMRect, side: TooltipSide): void {
  const { offsetWidth: width, offsetHeight: height } = element
  let left = anchor.left + (anchor.width - width) / 2
  let top = side === 'top' ? anchor.top - height - GAP : anchor.bottom + GAP
  if (side === 'right') {
    left = anchor.right + GAP
    top = anchor.top + (anchor.height - height) / 2
  }
  element.style.left = `${Math.max(GAP, Math.min(left, window.innerWidth - width - GAP))}px`
  element.style.top = `${Math.max(GAP, Math.min(top, window.innerHeight - height - GAP))}px`
}

/** Rendered in a portal so that panels with `overflow: hidden` do not clip it. */
export function Tooltip({ text, side = 'bottom', children }: TooltipProps) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const show = (element: Element, delay: number) => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setAnchor(element.getBoundingClientRect()), delay)
  }
  const hide = () => {
    window.clearTimeout(timer.current)
    setAnchor(null)
  }

  useEffect(() => () => window.clearTimeout(timer.current), [])

  return (
    <span
      className="inline-flex"
      onPointerEnter={(event) => show(event.currentTarget, HOVER_DELAY)}
      onPointerLeave={hide}
      onPointerDown={hide}
      onFocus={(event) => {
        if (event.target.matches(':focus-visible')) show(event.currentTarget, 0)
      }}
      onBlur={hide}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !anchor) return
        event.preventDefault()
        hide()
      }}
    >
      {children}
      {anchor &&
        createPortal(
          <span
            aria-hidden="true"
            ref={(element) => {
              if (element) place(element, anchor, side)
            }}
            className="motion-fade z-tooltip border-line bg-elevated text-label text-fg shadow-popover pointer-events-none fixed rounded-sm border px-2 py-1 whitespace-nowrap"
          >
            {text}
          </span>,
          document.body,
        )}
    </span>
  )
}
