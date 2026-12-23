import { VIEWPORT_PRESETS, type ViewportPresetId } from '@shared/types'
import { Monitor, Scan, Smartphone, Tablet, type LucideIcon } from 'lucide-react'
import { IconButton } from '../../components/ui/IconButton'
import { usePreviewStore } from '../../state/previewStore'
import { formatFpsReadout } from './fps'
import { tr } from '../../i18n/tr'

const VIEWPORT_ICONS: Readonly<Record<ViewportPresetId, LucideIcon>> = {
  responsive: Scan,
  desktop: Monitor,
  tablet: Tablet,
  mobile: Smartphone,
}

const VIEWPORT_IDS = Object.keys(VIEWPORT_PRESETS) as ViewportPresetId[]

function viewportHint(id: ViewportPresetId): string {
  const { label, size } = VIEWPORT_PRESETS[id]
  return size === null ? label : `${label} ${size.width} × ${size.height}`
}

function FpsReadout() {
  const text = usePreviewStore((state) => formatFpsReadout(state.status, state.fps, state.paused))
  return (
    <span
      data-testid="preview-fps"
      title={tr('Frame rate measured inside the preview')}
      className="text-label text-fg-secondary ml-auto shrink-0 px-1 font-mono tabular-nums"
    >
      {text}
    </span>
  )
}

export function PreviewToolbar() {
  const viewport = usePreviewStore((state) => state.viewport)
  const setViewport = usePreviewStore((state) => state.setViewport)

  return (
    <div className="border-line flex shrink-0 flex-wrap items-center gap-0.5 border-b px-1.5 py-0.5">
      <div role="group" aria-label={tr('Viewport')} className="flex gap-0.5">
        {VIEWPORT_IDS.map((id) => (
          <IconButton
            key={id}
            label={tr('{0} viewport', VIEWPORT_PRESETS[id].label)}
            tooltip={viewportHint(id)}
            icon={VIEWPORT_ICONS[id]}
            aria-pressed={viewport === id}
            className="aria-pressed:bg-selected"
            onClick={() => setViewport(id)}
          />
        ))}
      </div>
      <FpsReadout />
    </div>
  )
}
