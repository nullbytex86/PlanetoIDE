/**
 * Glass card over the top right corner of the preview stage. It belongs to the application, not to
 * the preview: it sits next to the sandboxed iframe and only changes the preview store.
 */
import { TWEAK_DEFINITIONS } from '@shared/types'
import {
  EyeOff,
  FastForward,
  Pause,
  Play,
  Rewind,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react'
import { IconButton } from '../../components/ui/IconButton'
import { FPS_HISTORY_LIMIT, usePreviewStore } from '../../state/previewStore'
import { fpsChartPoints } from './fps'
import { tr } from '../../i18n/tr'

const SPEED_STEP = 0.25
const CHART_HEIGHT = 32
const BUTTON_CLASSES = 'aria-disabled:opacity-disabled aria-disabled:hover:bg-transparent'

/** Decorative: the current value is readable as text in the preview toolbar. */
function FpsChart() {
  const samples = usePreviewStore((state) => state.fpsHistory)
  const width = FPS_HISTORY_LIMIT - 1
  const points = fpsChartPoints(samples, FPS_HISTORY_LIMIT, CHART_HEIGHT)

  return (
    <svg
      aria-hidden="true"
      data-testid="preview-fps-chart"
      viewBox={`0 0 ${width} ${CHART_HEIGHT}`}
      preserveAspectRatio="none"
      className="text-accent-purple mt-1 block h-8 w-full"
    >
      {samples.length > 1 && (
        <>
          <polygon
            points={`${FPS_HISTORY_LIMIT - samples.length},${CHART_HEIGHT} ${points} ${width},${CHART_HEIGHT}`}
            className="fill-[var(--fill-accent)]"
          />
          <polyline
            points={points}
            fill="none"
            stroke="currentColor"
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
          />
        </>
      )}
    </svg>
  )
}

interface HudControlsProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
}

export function HudControls({ open, onOpenChange }: HudControlsProps) {
  const paused = usePreviewStore((state) => state.paused)
  const speed = usePreviewStore((state) => state.tweaks.speed)
  const isDefault = usePreviewStore((state) =>
    Object.entries(TWEAK_DEFINITIONS).every(
      ([id, definition]) => state.tweaks[id as keyof typeof state.tweaks] === definition.default,
    ),
  )
  const setPaused = usePreviewStore((state) => state.setPaused)
  const setTweak = usePreviewStore((state) => state.setTweak)
  const resetTweaks = usePreviewStore((state) => state.resetTweaks)
  const { min, max } = TWEAK_DEFINITIONS.speed
  const value = speed.toFixed(2)

  // The toggle keeps its place in the tree, so it keeps the focus when the card changes.
  return (
    <div
      role="group"
      aria-label={tr('HUD controls')}
      className="border-line-strong bg-hud backdrop-blur-hud absolute top-2 right-2 rounded-md border p-1"
    >
      {open && <p className="text-label text-fg px-1 pb-0.5 font-semibold">{tr('HUD Controls')}</p>}
      <div className="flex gap-0.5">
        {open && (
          <>
            <IconButton
              label={paused ? tr('Resume preview') : tr('Pause preview')}
              icon={paused ? Play : Pause}
              onClick={() => setPaused(!paused)}
            />
            <IconButton
              label={tr('Reset tweaks')}
              tooltip={isDefault ? 'Reset tweaks: already at the defaults' : tr('Reset tweaks')}
              icon={RotateCcw}
              aria-disabled={isDefault}
              className={BUTTON_CLASSES}
              onClick={resetTweaks}
            />
            <IconButton
              label={tr('Decrease speed')}
              tooltip={
                speed <= min ? tr('Speed is at the minimum') : tr('Speed − (now {0})', value)
              }
              icon={Rewind}
              aria-disabled={speed <= min}
              className={BUTTON_CLASSES}
              onClick={() => setTweak('speed', speed - SPEED_STEP)}
            />
            <IconButton
              label={tr('Increase speed')}
              tooltip={
                speed >= max ? tr('Speed is at the maximum') : tr('Speed + (now {0})', value)
              }
              icon={FastForward}
              aria-disabled={speed >= max}
              className={BUTTON_CLASSES}
              onClick={() => setTweak('speed', speed + SPEED_STEP)}
            />
          </>
        )}
        <IconButton
          label={open ? tr('Hide HUD controls') : tr('Show HUD controls')}
          icon={open ? EyeOff : SlidersHorizontal}
          aria-expanded={open}
          onClick={() => onOpenChange(!open)}
        />
      </div>
      {open && <FpsChart />}
    </div>
  )
}
