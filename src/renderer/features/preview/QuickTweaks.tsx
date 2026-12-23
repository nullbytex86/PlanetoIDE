import { TWEAK_DEFINITIONS, TWEAK_IDS, type TweakId } from '@shared/types'
import { RotateCcw } from 'lucide-react'
import { useId, type CSSProperties } from 'react'
import { cx } from '../../components/ui/cx'
import { usePreviewStore } from '../../state/previewStore'
import { tr } from '../../i18n/tr'

const SLIDER_CLASSES = cx(
  'h-6 min-w-0 flex-1 cursor-pointer appearance-none bg-transparent',
  '[&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-full',
  '[&::-webkit-slider-runnable-track]:[background:var(--gradient-slider)_left/var(--fill)_100%_no-repeat,var(--slider-track)]',
  '[&::-webkit-slider-thumb]:-mt-[5px] [&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:appearance-none',
  '[&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[var(--slider-thumb)]',
  '[&:hover::-webkit-slider-thumb]:scale-110',
  'focus-visible:outline-none focus-visible:[&::-webkit-slider-thumb]:shadow-[0_0_0_2px_var(--focus-ring-color)]',
)

/** Shows as many decimals as the step of the tweak has. */
function formatValue(id: TweakId, value: number): string {
  const decimals = String(TWEAK_DEFINITIONS[id].step).split('.')[1]?.length ?? 0
  return value.toFixed(decimals)
}

function TweakSlider({ id }: { readonly id: TweakId }) {
  const inputId = useId()
  const value = usePreviewStore((state) => state.tweaks[id])
  const setTweak = usePreviewStore((state) => state.setTweak)
  const { label, min, max, step } = TWEAK_DEFINITIONS[id]
  const ratio = (value - min) / (max - min)
  const fill: CSSProperties & Record<'--fill', string> = { '--fill': `${ratio * 100}%` }

  return (
    <div>
      <div className="text-label flex items-baseline justify-between gap-2">
        <label htmlFor={inputId} className="text-fg-secondary truncate">
          {label}
        </label>
        <span aria-hidden="true" className="text-fg font-mono tabular-nums">
          {formatValue(id, value)}
        </span>
      </div>
      <div className="flex items-center gap-3">
        <input
          id={inputId}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => setTweak(id, event.target.valueAsNumber)}
          style={fill}
          className={SLIDER_CLASSES}
        />
        {/* Decorative mirror of the slider. */}
        <span
          aria-hidden="true"
          className="bg-gradient-knob border-line shadow-card relative size-7 shrink-0 rounded-full border"
          style={{ transform: `rotate(${ratio * 270 - 135}deg)` }}
        >
          <span className="bg-fg absolute top-0.5 left-1/2 h-2 w-0.5 -translate-x-1/2 rounded-full" />
        </span>
      </div>
    </div>
  )
}

/** The five Live Preview parameters, for the right sidebar. */
export function QuickTweaks() {
  const titleId = useId()
  const resetTweaks = usePreviewStore((state) => state.resetTweaks)
  const isDefault = usePreviewStore((state) =>
    TWEAK_IDS.every((id) => state.tweaks[id] === TWEAK_DEFINITIONS[id].default),
  )

  return (
    <section
      aria-labelledby={titleId}
      className="border-line bg-card-warm flex flex-col gap-2 rounded-md border p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 id={titleId} className="text-body font-semibold">
          {tr('Quick Tweaks')}
        </h3>
        <button
          type="button"
          aria-label={tr('Reset Quick Tweaks to defaults')}
          // Stays focusable, so the reason can be read and focus is not lost after a reset.
          aria-disabled={isDefault}
          title={isDefault ? tr('Already at the default values') : undefined}
          onClick={resetTweaks}
          className="text-label text-fg-secondary hover:bg-hover hover:text-fg active:bg-pressed aria-disabled:opacity-disabled flex h-6 items-center gap-1 rounded-sm px-1.5 aria-disabled:hover:bg-transparent"
        >
          <RotateCcw aria-hidden="true" className="size-icon-sm" />
          {tr('Reset')}
        </button>
      </div>
      {TWEAK_IDS.map((id) => (
        <TweakSlider key={id} id={id} />
      ))}
    </section>
  )
}
