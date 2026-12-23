import type { BottomTabId } from '@shared/types'
import { Maximize2, Minimize2, X } from 'lucide-react'
import { useState } from 'react'
import { cx } from '../components/ui/cx'
import { ErrorBoundary } from '../components/ui/ErrorBoundary'
import { IconButton } from '../components/ui/IconButton'
import { TabList, tabId, tabPanelId } from '../components/ui/Tabs'
import { useT, type TranslationKey } from '../i18n'
import { MAXIMIZE_PANEL_SHORTCUT, PANEL_SHORTCUTS } from '../layout/shortcuts'
import { isPanelOnScreen, useLayoutStore } from '../state/layoutStore'
import { BOTTOM_TAB_LABELS } from './activities'
import { slots } from './slots'
import { tr } from '../i18n/tr'

const VISIBLE_BOTTOM_TABS: readonly BottomTabId[] = [
  'terminal',
  'problems',
  'output',
  'debug-console',
]
const PREFIX = 'bottom'

/** `height` is ignored while maximized. */
export function BottomPanel({ height }: { readonly height: number }) {
  const t = useT()
  const onScreen = useLayoutStore((state) => isPanelOnScreen(state, 'bottomPanel'))
  const maximized = useLayoutStore((state) => state.layout.maximized === 'bottomPanel')
  const storedTab = useLayoutStore((state) => state.layout.activeBottomTab)
  const activeTab: BottomTabId = VISIBLE_BOTTOM_TABS.includes(storedTab) ? storedTab : 'terminal'
  const selectTab = useLayoutStore((state) => state.showBottomTab)
  const toggleMaximized = useLayoutStore((state) => state.toggleMaximized)
  const hidePanel = useLayoutStore((state) => state.hidePanel)
  const { BottomPanelContent } = slots
  const translatedTabs = VISIBLE_BOTTOM_TABS.map((id) => ({
    id,
    label: t(`bottom.${id}` as TranslationKey),
  }))

  const [visited, setVisited] = useState<readonly BottomTabId[]>([activeTab])
  if (!visited.includes(activeTab)) setVisited([...visited, activeTab])

  return (
    <section
      id="bottom-panel"
      aria-label={tr('Bottom Panel')}
      data-region="bottomPanel"
      data-hidden={!onScreen}
      style={maximized ? undefined : { height }}
      className={cx(
        'border-line bg-terminal min-h-0 flex-col overflow-hidden border-t',
        maximized ? 'flex-1' : 'shrink-0',
        onScreen ? 'flex' : 'hidden',
      )}
    >
      <header className="h-panel-header bg-sidebar border-line flex shrink-0 items-center gap-2 border-b pr-1.5">
        <div className="h-full min-w-0 flex-1">
          <TabList
            label={tr('Bottom panel views')}
            items={translatedTabs}
            activeId={activeTab}
            onSelect={selectTab}
            idPrefix={PREFIX}
          />
        </div>
        <IconButton
          label={maximized ? tr('Restore Bottom Panel') : tr('Maximize Bottom Panel')}
          tooltip={`${maximized ? tr('Restore') : tr('Maximize')} (${MAXIMIZE_PANEL_SHORTCUT})`}
          icon={maximized ? Minimize2 : Maximize2}
          onClick={() => toggleMaximized('bottomPanel')}
        />
        <IconButton
          label={tr('Close Bottom Panel')}
          tooltip={tr('Hide ({0})', PANEL_SHORTCUTS.bottomPanel)}
          icon={X}
          onClick={() => hidePanel('bottomPanel')}
        />
      </header>
      {VISIBLE_BOTTOM_TABS.map((tab) => (
        <div
          key={tab}
          role="tabpanel"
          id={tabPanelId(PREFIX, tab)}
          aria-labelledby={tabId(PREFIX, tab)}
          tabIndex={0}
          className={cx(
            'focus-visible:shadow-focus-inset min-h-0 flex-1 overflow-auto outline-none',
            tab !== activeTab && 'hidden',
          )}
        >
          {visited.includes(tab) && (
            <ErrorBoundary name={BOTTOM_TAB_LABELS[tab]}>
              <BottomPanelContent tab={tab} active={onScreen && tab === activeTab} />
            </ErrorBoundary>
          )}
        </div>
      ))}
    </section>
  )
}
