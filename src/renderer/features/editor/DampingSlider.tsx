import { TWEAK_DEFINITIONS } from '@shared/types'
import { Minus, Plus } from 'lucide-react'
import type { CSSProperties } from 'react'
import { cx } from '../../components/ui/cx'
import { usePreviewStore } from '../../state/previewStore'
import { tr } from '../../i18n/tr'

const { min, max, step } = TWEAK_DEFINITIONS.friction
const DECIMALS = String(step).split('.')[1]?.length ?? 0

const BUTTON =
  'text-fg-secondary hover:bg-hover hover:text-fg active:bg-pressed focus-visible:shadow-focus-inset disabled:opacity-disabled flex size-5 shrink-0 items-center justify-center rounded-xs outline-none disabled:hover:bg-transparent'

/** Same look as the Quick-tweaks sliders: 4 px track, 14 px light thumb, gradient fill. */
const SLIDER = cx(
  'h-5 w-24 cursor-pointer appearance-none bg-transparent',
  '[&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-full',
  '[&::-webkit-slider-runnable-track]:[background:var(--gradient-slider)_left/var(--fill)_100%_no-repeat,var(--slider-track)]',
  '[&::-webkit-slider-thumb]:-mt-[5px] [&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:appearance-none',
  '[&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[var(--slider-thumb)]',
  '[&:hover::-webkit-slider-thumb]:scale-110',
  'focus-visible:outline-none focus-visible:[&::-webkit-slider-thumb]:shadow-[0_0_0_2px_var(--focus-ring-color)]',
)

/**
 * The `damping` widget inside the code. It edits the live `friction` tweak of the preview, not
 * the source text.
 */
export function DampingSlider({ onExit }: { readonly onExit: () => void }) {
  const value = usePreviewStore((state) => state.tweaks.friction)
  const setTweak = usePreviewStore((state) => state.setTweak)
  const text = value.toFixed(DECIMALS)
  const fill: CSSProperties & Record<'--fill', string> = {
    '--fill': `${((value - min) / (max - min)) * 100}%`,
  }

  return (
    <div
      role="group"
      aria-label={tr('Damping, bound to the Live Preview friction')}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        onExit()
      }}
      className="text-label flex h-6 items-center gap-2 font-sans"
    >
      <span aria-hidden="true" className="text-fg-secondary font-mono tabular-nums">
        {tr('damping:')} <span className="text-accent-orange">{text}</span>
      </span>
      <div className="border-line bg-elevated shadow-card flex h-6 items-center gap-1 rounded-sm border px-0.5">
        <button
          type="button"
          aria-label={tr('Decrease damping')}
          disabled={value <= min}
          onClick={() => setTweak('friction', value - step)}
          className={BUTTON}
        >
          <Minus aria-hidden="true" className="size-icon-sm" />
        </button>
        <input
          type="range"
          aria-label={tr('Damping (Live Preview friction)')}
          aria-valuetext={text}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => setTweak('friction', event.target.valueAsNumber)}
          style={fill}
          className={SLIDER}
        />
        <button
          type="button"
          aria-label={tr('Increase damping')}
          disabled={value >= max}
          onClick={() => setTweak('friction', value + step)}
          className={BUTTON}
        >
          <Plus aria-hidden="true" className="size-icon-sm" />
        </button>
      </div>
      <span className="text-fg-secondary text-caption">{tr('Live Preview')}</span>
    </div>
  )
}
