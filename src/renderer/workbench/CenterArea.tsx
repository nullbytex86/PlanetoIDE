import { PANEL_SIZE_LIMITS } from '@shared/types'
import { cx } from '../components/ui/cx'
import { ErrorBoundary } from '../components/ui/ErrorBoundary'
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

/** Architectural central workspace: Code Editor on top, Bottom Panel underneath, 1px dividers. */
export function CenterArea() {
  const maximized = useLayoutStore((state) => (state.layout.zen ? null : state.layout.maximized))
  const bottomShown = useLayoutStore((state) => isPanelOnScreen(state, 'bottomPanel'))
  const bottomSize = usePanelSize('bottomPanel')
  const setSize = useLayoutStore((state) => state.setPanelSize)
  const resetSize = useLayoutStore((state) => state.resetPanelSize)

  const [contentRef, content] = useElementSize()
  const { FlowCanvas } = slots

  const bottomLimits = PANEL_SIZE_LIMITS.bottomPanel
  const room = content.height - MIN_EDITOR_ROW
  const bottomMax =
    content.height === 0 ? bottomLimits.max : clamp(room, bottomLimits.min, bottomLimits.max)
  const bottomHeight = Math.min(bottomSize, bottomMax)

  const editorVisible = maximized !== 'bottomPanel'

  return (
    <main className="bg-editor flex min-w-0 flex-1 flex-col">
      <div ref={contentRef} className="flex min-h-0 flex-1 flex-col">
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
