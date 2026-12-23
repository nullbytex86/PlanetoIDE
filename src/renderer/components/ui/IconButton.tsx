import type { LucideIcon } from 'lucide-react'
import type { ButtonHTMLAttributes } from 'react'
import { cx } from './cx'
import { Tooltip, type TooltipSide } from './Tooltip'

export interface IconButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'aria-label' | 'children'
> {
  readonly label: string
  readonly icon: LucideIcon
  /** Defaults to `label`. */
  readonly tooltip?: string
  readonly tooltipSide?: TooltipSide
}

export function IconButton({
  label,
  icon: Icon,
  tooltip,
  tooltipSide,
  className,
  ...button
}: IconButtonProps) {
  return (
    <Tooltip text={tooltip ?? label} side={tooltipSide}>
      <button
        type="button"
        aria-label={label}
        className={cx(
          'size-control text-fg-secondary hover:bg-hover hover:text-fg active:bg-pressed aria-pressed:text-fg disabled:opacity-disabled flex shrink-0 items-center justify-center rounded-sm disabled:hover:bg-transparent',
          className,
        )}
        {...button}
      >
        <Icon aria-hidden="true" className="size-icon-md" strokeWidth={1.75} />
      </button>
    </Tooltip>
  )
}
