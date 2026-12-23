import { buildPreviewUrl } from '@shared/preview-protocol'
import { VIEWPORT_PRESETS } from '@shared/types'
import { ExternalLink, RotateCw, TriangleAlert } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { cx } from '../../components/ui/cx'
import { useElementSize } from '../../layout/useElementSize'
import { isDesktop, planeto } from '../../services/planeto'
import { usePreviewStore } from '../../state/previewStore'
import { useResolvedReducedMotion } from '../../state/settingsStore'
import { HudControls } from './HudControls'
import { PlayerBar } from './PlayerBar'
import { PreviewToolbar } from './PreviewToolbar'
import { usePreviewBridge } from './usePreviewBridge'
import { tr } from '../../i18n/tr'

/** Free space around a fixed-size viewport, in CSS pixels. */
const FRAME_MARGIN = 16

/** Narrower stages start with the HUD collapsed. */
const HUD_MIN_STAGE_WIDTH = 320

/** Glass buttons over the preview, readable above any content. */
const OVERLAY_BUTTON =
  'h-control border-line-strong bg-hud backdrop-blur-hud text-label text-fg hover:bg-elevated active:bg-elevated pointer-events-auto flex items-center gap-1.5 rounded-sm border px-2.5'

const UNAVAILABLE_MESSAGE = isDesktop
  ? tr('The preview did not respond.')
  : tr('The preview did not respond. It runs in the desktop app.')

function subscribeToVisibility(onChange: () => void): () => void {
  document.addEventListener('visibilitychange', onChange)
  return () => document.removeEventListener('visibilitychange', onChange)
}

function StatusChip({ besideHud }: { readonly besideHud: boolean }) {
  const status = usePreviewStore((state) => state.status)
  const unresponsive = usePreviewStore((state) => state.unresponsive)
  const label = { loading: tr('Loading…'), running: tr('Live Vibe Render'), paused: tr('Paused') }
  if (status === 'error') return null
  const dot = unresponsive ? 'bg-warning' : status === 'running' ? 'bg-live' : 'bg-fg-muted'
  return (
    <p
      role="status"
      className={cx(
        'min-h-control border-line-strong bg-hud backdrop-blur-hud text-label text-fg pointer-events-none absolute top-2 left-2 flex items-center gap-1.5 rounded-sm border px-2 py-1',
        besideHud ? 'max-w-[calc(100%-12rem)]' : 'max-w-[calc(100%-4rem)]',
      )}
    >
      <span aria-hidden="true" className={`${dot} size-2 shrink-0 rounded-full`} />
      {unresponsive ? tr('Not responding. Reload the preview.') : label[status]}
    </p>
  )
}

function ErrorOverlay() {
  const message = usePreviewStore((state) => state.errorMessage)
  return (
    <div
      role="alert"
      className="bg-preview absolute inset-0 flex flex-col items-center justify-center gap-2 overflow-auto p-3 pb-12 text-center"
    >
      <TriangleAlert aria-hidden="true" className="size-icon-lg text-error shrink-0" />
      <p className="text-body text-fg font-medium">{tr('Live Preview is unavailable')}</p>
      {/* Untrusted text from the preview: rendered as plain text only. */}
      <p className="text-label text-fg-secondary max-w-full break-words select-text">
        {message}
      </p>{' '}
    </div>
  )
}

export function LivePreview() {
  const frameRef = useRef<HTMLIFrameElement>(null)
  const [stageRef, stage] = useElementSize()
  const [externalError, setExternalError] = useState<string | null>(null)
  const instanceId = usePreviewStore((state) => state.instanceId)
  const status = usePreviewStore((state) => state.status)
  const paused = usePreviewStore((state) => state.paused)
  const unresponsive = usePreviewStore((state) => state.unresponsive)
  const viewport = usePreviewStore((state) => state.viewport)
  const reload = usePreviewStore((state) => state.reload)
  const reducedMotion = useResolvedReducedMotion()
  /** `null`: the user has not chosen, so the stage width decides. */
  const [hudChoice, setHudChoice] = useState<boolean | null>(null)
  const pageVisible = useSyncExternalStore(
    subscribeToVisibility,
    () => document.visibilityState === 'visible',
  )

  // Leaving retires the instance id, so every mount gets its own and old messages are ignored.
  useLayoutEffect(() => () => usePreviewStore.getState().detach(), [])

  // A hidden preview is paused: it must not burn CPU, and its frame rate would be meaningless.
  const onScreen = pageVisible && stage.width > 0 && stage.height > 0
  const running = !paused && onScreen

  useEffect(() => {
    if (!running) usePreviewStore.getState().reportFps(instanceId, null)
  }, [running, instanceId])

  usePreviewBridge({
    frameRef,
    instanceId,
    running,
    reducedMotion,
    unavailableMessage: UNAVAILABLE_MESSAGE,
  })

  const openExternal = async () => {
    setExternalError(null)
    const result = await planeto.preview.openDemoExternal()
    if (!result.ok) setExternalError(result.error.message)
  }

  const { size, label } = VIEWPORT_PRESETS[viewport]
  const scale =
    size === null
      ? 1
      : Math.max(
          0,
          Math.min(
            1,
            (stage.width - FRAME_MARGIN) / size.width,
            (stage.height - FRAME_MARGIN) / size.height,
          ),
        )
  const hudOpen = hudChoice ?? stage.width >= HUD_MIN_STAGE_WIDTH
  const reported = !unresponsive && (status === 'running' || status === 'paused')

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PreviewToolbar />
      {externalError !== null && (
        <p role="alert" className="text-label text-error border-line shrink-0 border-b px-3 py-1">
          {externalError}
        </p>
      )}
      <div
        ref={stageRef}
        data-testid={reported ? 'preview-ready' : 'preview-stage'}
        className="bg-gradient-preview relative min-h-0 flex-1 overflow-hidden"
      >
        {/* The same element is kept across viewport changes, so the demo is not restarted. */}
        <iframe
          key={instanceId}
          ref={frameRef}
          title={tr('PlanetoIDE Live Preview')}
          src={buildPreviewUrl(isDesktop ? 'electron' : 'browser', instanceId)}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          className={
            size === null
              ? 'absolute inset-0 size-full border-0'
              : 'outline-line-strong absolute top-1/2 left-1/2 max-w-none outline'
          }
          style={
            size === null
              ? undefined
              : {
                  width: size.width,
                  height: size.height,
                  border: 0,
                  transform: `translate(-50%, -50%) scale(${scale})`,
                }
          }
        />
        {status === 'error' ? (
          <ErrorOverlay />
        ) : (
          <>
            <StatusChip besideHud={hudOpen} />
            <HudControls open={hudOpen} onOpenChange={setHudChoice} />
          </>
        )}
        {size !== null && status !== 'error' && (
          <p className="text-caption text-fg-secondary bg-hud backdrop-blur-hud pointer-events-none absolute right-2 bottom-11 rounded-xs px-1.5">
            {label} {size.width} × {size.height} · {Math.round(scale * 100)}%
          </p>
        )}
        {/* After the error overlay, so that Reload stays reachable when the preview failed. */}
        <div className="pointer-events-none absolute right-2 bottom-2 left-2 flex flex-wrap gap-1.5">
          <button
            type="button"
            aria-label={tr('Reload preview')}
            onClick={reload}
            className={OVERLAY_BUTTON}
          >
            <RotateCw aria-hidden="true" className="size-icon-sm" />
            {tr('Reload')}
          </button>
          {/* The browser build cannot open it, so it is not offered there. */}
          {isDesktop && (
            <button type="button" onClick={() => void openExternal()} className={OVERLAY_BUTTON}>
              <ExternalLink aria-hidden="true" className="size-icon-sm" />
              {tr('Open in browser')}
            </button>
          )}
        </div>
      </div>
      {/* Below the stage, not over it: it never covers the canvas. */}
      <PlayerBar />
    </div>
  )
}
