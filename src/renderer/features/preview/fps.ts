import type { PreviewStatus } from '@shared/types'
import { tr } from '../../i18n/tr'

/** Text of an FPS readout. A number appears only for a current sample of a running preview. */
export function formatFpsReadout(
  status: PreviewStatus,
  fps: number | null,
  paused = false,
): string {
  if (status === 'error') return tr('Unavailable')
  if (paused || status === 'paused') return tr('Paused')
  if (status !== 'running' || fps === null) return '—'
  return `${Math.round(fps)} FPS`
}

/** Lowest top of the chart scale, so that a steady 60 FPS does not look like a ceiling hit. */
const CHART_MIN_SCALE = 75

/**
 * SVG polyline points of the FPS chart in a `(slots - 1) x height` box. The newest sample is at
 * the right edge; missing history stays empty.
 */
export function fpsChartPoints(samples: readonly number[], slots: number, height: number): string {
  const top = Math.max(CHART_MIN_SCALE, ...samples)
  const first = slots - samples.length
  return samples
    .map((fps, index) => `${first + index},${Number((height - (fps / top) * height).toFixed(2))}`)
    .join(' ')
}
