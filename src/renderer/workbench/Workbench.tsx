import { PANEL_SIZE_LIMITS } from '@shared/types'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { cx } from '../components/ui/cx'
import { CENTER_PADDING, MIN_EDITOR_WIDTH, MIN_PREVIEW_WIDTH, PANEL_GAP } from '../layout/autoSize'
import { layoutModeOf } from '../layout/modes'
import { clamp } from '../layout/persistence'
import { ResizeHandle } from '../layout/ResizeHandle'
import { useLayoutShortcuts } from '../layout/shortcuts'
import { useElementSize } from '../layout/useElementSize'
import { useAiStore } from '../state/aiStore'
import { isPanelOnScreen, isPanelShown, useLayoutStore } from '../state/layoutStore'
import { CenterArea } from './CenterArea'
import { useCommandShortcuts } from './commands/useCommandShortcuts'
import { ProjectMapGraphModal } from '../features/map'
import { LocalAudio, MiniPlayer } from '../features/music'
import { TasksBoardModal } from '../features/tasks'
import { useOpenFolderShortcut } from './openFolder'
import { CommandPalette } from './palette/CommandPalette'
import { PrimarySidebar } from './PrimarySidebar'
import { RightSidebar } from './RightSidebar'
import { ShellDialogs } from './ShellDialogs'
import { StatusBar } from './StatusBar'
import { ContextBar } from './topbar/ContextBar'
import { TopBar } from './topbar/TopBar'
import { captureSizeRestore, usePanelSize } from './usePanelSize'
import { ZenBar } from './ZenBar'
import { tr } from '../i18n/tr'

const ACTIVITY_BAR_WIDTH = 48

/** Largest width a sidebar may take without squeezing the central area. */
function maxSidebarWidth(
  panel: 'primarySidebar' | 'rightSidebar' | 'aiFocus',
  workbenchWidth: number,
  centerWidth: number,
  otherWidth: number,
): number {
  const { min, max } = PANEL_SIZE_LIMITS[panel]
  if (workbenchWidth === 0) return max
  return clamp(workbenchWidth - ACTIVITY_BAR_WIDTH - centerWidth - otherWidth, min, max)
}

/** Moves focus somewhere visible when the element holding it disappears. */
function useFocusRescue(): void {
  const layout = useLayoutStore((state) => state.layout)
  const autoHidden = useLayoutStore((state) => state.autoHidden)
  const wasZen = useRef(layout.zen)

  useLayoutEffect(() => {
    const leftZen = wasZen.current && !layout.zen
    wasZen.current = layout.zen
    const active = document.activeElement
    const region = active?.closest<HTMLElement>('[data-hidden="true"]')
    const lost = active === null || active === document.body

    if (layout.zen) {
      if (lost || region) document.querySelector<HTMLElement>('[data-zen-exit]')?.focus()
      return
    }
    const panel = region?.dataset['region'] ?? (leftZen && lost ? 'primarySidebar' : undefined)
    if (!panel) return
    document.querySelector<HTMLElement>(`[data-panel-toggle="${panel}"]`)?.focus()
  }, [layout, autoHidden])
}

/**
 * A request to focus the prompt shows the panel that holds it. This is a store subscription so that
 * both changes render together and the composer can take focus.
 */
function useRevealAssistant(): void {
  useEffect(
    () =>
      useAiStore.subscribe((state, previous) => {
        if (state.focusRequest === previous.focusRequest) return
        useLayoutStore.getState().showPanel('rightSidebar')
      }),
    [],
  )
}

export function Workbench() {
  const setViewportWidth = useLayoutStore((state) => state.setViewportWidth)
  const zen = useLayoutStore((state) => state.layout.zen)
  const primaryShown = useLayoutStore((state) => isPanelShown(state, 'primarySidebar'))
  const rightShown = useLayoutStore((state) => isPanelShown(state, 'rightSidebar'))
  const previewShown = useLayoutStore((state) => isPanelOnScreen(state, 'preview'))
  // AI Focus has its own width for the right sidebar.
  const rightPanel = useLayoutStore((state) =>
    layoutModeOf(state.layout) === 'ai' ? 'aiFocus' : 'rightSidebar',
  )
  const primarySize = usePanelSize('primarySidebar')
  const rightSize = usePanelSize(rightPanel)
  const setSize = useLayoutStore((state) => state.setPanelSize)
  const resetSize = useLayoutStore((state) => state.resetPanelSize)
  const [bodyRef, body] = useElementSize()

  useLayoutShortcuts()
  useCommandShortcuts()
  useOpenFolderShortcut()
  useFocusRescue()
  useRevealAssistant()

  useEffect(() => {
    const update = () => setViewportWidth(window.innerWidth)
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [setViewportWidth])

  const centerWidth =
    MIN_EDITOR_WIDTH + (previewShown ? PANEL_GAP + MIN_PREVIEW_WIDTH : 0) + 2 * CENTER_PADDING
  const primaryMax = maxSidebarWidth(
    'primarySidebar',
    body.width,
    centerWidth,
    rightShown ? rightSize : 0,
  )
  const primaryWidth = Math.min(primarySize, primaryMax)
  const rightMax = maxSidebarWidth(
    rightPanel,
    body.width,
    centerWidth,
    primaryShown ? primaryWidth : 0,
  )
  const rightWidth = Math.min(rightSize, rightMax)

  return (
    <div data-testid="workbench-ready" className="bg-gradient-app flex h-full flex-col">
      {zen ? (
        <ZenBar />
      ) : (
        <>
          <TopBar />
          <ContextBar />
        </>
      )}
      <div ref={bodyRef} className="flex min-h-0 flex-1">
        <PrimarySidebar width={primaryWidth} />
        <ResizeHandle
          label={tr('Resize Primary Sidebar')}
          orientation="vertical"
          variant="overlay"
          controls="primary-sidebar"
          hidden={!primaryShown}
          value={primaryWidth}
          min={PANEL_SIZE_LIMITS.primarySidebar.min}
          max={primaryMax}
          step={16}
          onChange={(value) => setSize('primarySidebar', value)}
          onReset={() => resetSize('primarySidebar')}
          captureRestore={() => captureSizeRestore('primarySidebar')}
        />
        <CenterArea />
        <ResizeHandle
          label={tr('Resize Right Sidebar')}
          orientation="vertical"
          variant="overlay"
          invert
          controls="right-sidebar"
          hidden={!rightShown}
          value={rightWidth}
          min={PANEL_SIZE_LIMITS[rightPanel].min}
          max={rightMax}
          step={16}
          onChange={(value) => setSize(rightPanel, value)}
          onReset={() => resetSize(rightPanel)}
          captureRestore={() => captureSizeRestore(rightPanel)}
        />
        <RightSidebar width={rightWidth} />
      </div>
      {/* Stays mounted in Zen, like every other region. */}
      <div data-hidden={zen} className={cx(zen ? 'hidden' : 'contents')}>
        <StatusBar />
      </div>
      <CommandPalette />
      <ShellDialogs />
      <ProjectMapGraphModal />
      <TasksBoardModal />
      <LocalAudio />
      <MiniPlayer />
    </div>
  )
}
