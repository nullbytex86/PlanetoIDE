import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { cx } from '../components/ui/cx'
import { clamp } from './persistence'
import { tr } from '../i18n/tr'

export interface ResizeHandleProps {
  readonly label: string
  /** Orientation of the separator line: `vertical` resizes a width. */
  readonly orientation: 'vertical' | 'horizontal'
  readonly value: number
  readonly min: number
  readonly max: number
  /** Keyboard step in value units; Shift multiplies it by 4. */
  readonly step: number
  /** `true` when the resized panel is after the separator (right or below). */
  readonly invert?: boolean
  /** Pixels that correspond to one value unit; read when a drag or key press starts. */
  readonly pixelsPerUnit?: () => number
  readonly formatValue?: (value: number) => string
  readonly onChange: (value: number) => void
  readonly onReset: () => void
  /**
   * Called when a drag starts; the returned function undoes the drag on Escape. Without it the
   * start value is passed to `onChange`.
   */
  readonly captureRestore?: () => () => void
  readonly controls: string
  /** `overlay` takes no layout space; `gap` fills the space between two panels. */
  readonly variant: 'overlay' | 'gap'
  readonly hidden?: boolean
}

interface Drag {
  readonly pointerId: number
  readonly origin: number
  readonly value: number
  readonly scale: number
  readonly restore: (() => void) | undefined
}

export function ResizeHandle(props: ResizeHandleProps) {
  const { orientation, value, min, max, step, invert = false, variant, onChange } = props
  const vertical = orientation === 'vertical'
  const drag = useRef<Drag | null>(null)
  const [dragging, setDragging] = useState(false)

  const direction = invert ? -1 : 1
  const update = (next: number) => onChange(clamp(next, min, max))

  const endDrag = () => {
    drag.current = null
    setDragging(false)
    delete document.body.dataset['resizing']
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.currentTarget.focus()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = {
      pointerId: event.pointerId,
      origin: vertical ? event.clientX : event.clientY,
      value,
      scale: props.pixelsPerUnit?.() ?? 1,
      restore: props.captureRestore?.(),
    }
    setDragging(true)
    document.body.dataset['resizing'] = 'true'
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId || current.scale <= 0) return
    const position = vertical ? event.clientX : event.clientY
    update(current.value + (direction * (position - current.origin)) / current.scale)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && drag.current) {
      event.preventDefault()
      if (drag.current.restore) drag.current.restore()
      else onChange(drag.current.value)
      event.currentTarget.releasePointerCapture(drag.current.pointerId)
      endDrag()
      return
    }
    const amount = step * (event.shiftKey ? 4 : 1)
    const forward = vertical ? 'ArrowRight' : 'ArrowDown'
    const backward = vertical ? 'ArrowLeft' : 'ArrowUp'
    if (event.key === forward) update(value + direction * amount)
    else if (event.key === backward) update(value - direction * amount)
    else if (event.key === 'Home') update(min)
    else if (event.key === 'End') update(max)
    else if (event.key === 'Enter') props.onReset()
    else return
    event.preventDefault()
  }

  return (
    <div
      className={cx(
        'relative shrink-0',
        variant === 'gap' ? (vertical ? 'w-panel-gap' : 'h-panel-gap') : vertical ? 'w-0' : 'h-0',
        props.hidden && 'hidden',
      )}
    >
      <div
        role="separator"
        tabIndex={0}
        aria-label={props.label}
        aria-orientation={orientation}
        aria-controls={props.controls}
        aria-valuenow={Math.round(value * 100) / 100}
        aria-valuemin={min}
        aria-valuemax={Math.round(max * 100) / 100}
        aria-valuetext={props.formatValue?.(value) ?? tr('{0} pixels', Math.round(value))}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onDoubleClick={props.onReset}
        onKeyDown={handleKeyDown}
        className={cx(
          'group z-resize absolute flex touch-none justify-center outline-none',
          vertical
            ? 'inset-y-0 left-1/2 w-resize-handle -translate-x-1/2 cursor-col-resize'
            : 'inset-x-0 top-1/2 h-resize-handle -translate-y-1/2 cursor-row-resize flex-col',
        )}
      >
        <span
          aria-hidden="true"
          className={cx(
            'bg-accent-purple rounded-full transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100',
            vertical ? 'h-full w-0.5' : 'h-0.5 w-full',
            dragging ? 'opacity-100' : 'opacity-0',
          )}
        />
      </div>
    </div>
  )
}
