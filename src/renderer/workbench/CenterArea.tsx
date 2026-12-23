import { PANEL_SIZE_LIMITS } from '@shared/types'
import { cx } from '../components/ui/cx'
import { ErrorBoundary } from '../components/ui/ErrorBoundary'
import { previewShareRange } from '../layout/autoSize'
import { clamp } from '../layout/persistence'
import { ResizeHandle } from '../layout/ResizeHandle'
import { useElementSize } from '../layout/useElementSize'
import { isPanelOnScreen, useLayoutStore } from '../state/layoutStore'
import { BottomPanel } from './BottomPanel'
import { slots } from './slots'
import { captureSizeRestore, usePanelSize } from './usePanelSize'
import { tr } from '../i18n/tr'

/** Height the editor row keeps when the bottom panel is resized. */
const MIN_EDITOR_ROW = 180

/** Central workspace: editor and optional Live Preview side by side, Bottom Panel underneath. */
export function CenterArea() {
  const maximized = useLayoutStore((state) => (state.layout.zen ? null : state.layout.maximized))
  const bottomShown = useLayoutStore((state) => isPanelOnScreen(state, 'bottomPanel'))
  const bottomSize = usePanelSize('bottomPanel')
  const setSize = useLayoutStore((state) => state.setPanelSize)
  const resetSize = useLayoutStore((state) => state.resetPanelSize)

  const [contentRef, content] = useElementSize()
  const [rowRef, row] = useElementSize()
  const previewShown = useLayoutStore((state) => isPanelOnScreen(state, 'preview'))
  const previewSize = usePanelSize('preview')
  const { FlowCanvas, LivePreview } = slots

  const shareLimits = previewShareRange(row.width)
  const previewShare = clamp(previewSize, shareLimits.min, shareLimits.max)
  const previewFills = maximized === 'preview'

  const bottomLimits = PANEL_SIZE_LIMITS.bottomPanel
  const room = content.height - MIN_EDITOR_ROW
  const bottomMax =
    content.height === 0 ? bottomLimits.max : clamp(room, bottomLimits.min, bottomLimits.max)
  const bottomHeight = Math.min(bottomSize, bottomMax)

  const rowVisible = maximized !== 'bottomPanel'
  const editorVisible = !previewFills

  return (
    <main className="bg-editor flex min-w-0 flex-1 flex-col">
      <div ref={contentRef} className="flex min-h-0 flex-1 flex-col">
        <div ref={rowRef} className={cx('min-h-0 flex-1', rowVisible ? 'flex' : 'hidden')}>
          <section
            id="flow-canvas"
            aria-label={tr('Code Editor')}
            className={cx(
              'bg-editor min-h-0 min-w-0 flex-1 flex-col',
              editorVisible ? 'flex' : 'hidden',
            )}
          >
            <ErrorBoundary name="Code Editor">
              <FlowCanvas />
            </ErrorBoundary>
          </section>

          <ResizeHandle
            label={tr('Resize Preview')}
            orientation="vertical"
            variant="overlay"
            invert
            controls="live-preview"
            hidden={!previewShown || maximized !== null}
            value={previewShare}
            min={shareLimits.min}
            max={shareLimits.max}
            step={0.02}
            pixelsPerUnit={() => row.width}
            formatValue={(value) => tr('{0} percent', Math.round(value * 100))}
            onChange={(value) => setSize('preview', value)}
            onReset={() => resetSize('preview')}
            captureRestore={() => captureSizeRestore('preview')}
          />
          {/* Unmounted when off screen, so a hidden page neither runs nor keeps its memory. */}
          {previewShown && (
            <section
              id="live-preview"
              data-region="preview"
              aria-label={tr('Live Preview')}
              className={cx(
                'border-line bg-editor flex min-h-0 min-w-0 flex-col',
                previewFills ? 'flex-1' : 'shrink-0 border-l',
              )}
              style={previewFills ? undefined : { width: `${previewShare * 100}%` }}
            >
              <ErrorBoundary name="Live Preview">
                <LivePreview />
              </ErrorBoundary>
            </section>
          )}
        </div>

        <ResizeHandle
          label={tr('Resize Bottom Panel')}
          orientation="horizontal"
          variant="overlay"
          invert
          controls="bottom-panel"
          hidden={!bottomShown || maximized !== null}
          value={bottomHeight}
          min={bottomLimits.min}
          max={bottomMax}
          step={16}
          onChange={(value) => setSize('bottomPanel', value)}
          onReset={() => resetSize('bottomPanel')}
          captureRestore={() => captureSizeRestore('bottomPanel')}
        />
        <BottomPanel height={bottomHeight} />
      </div>
    </main>
  )
}
