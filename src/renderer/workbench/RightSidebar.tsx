import { cx } from '../components/ui/cx'
import { ErrorBoundary } from '../components/ui/ErrorBoundary'
import { AiModelsPanel } from '../features/ai'
import { SpotifyWidget } from '../features/music'
import { isPanelShown, useLayoutStore } from '../state/layoutStore'
import { useShellStore } from './commands/shellStore'
import { tr } from '../i18n/tr'

export function RightSidebar({ width }: { readonly width: number }) {
  const shown = useLayoutStore((state) => isPanelShown(state, 'rightSidebar'))

  return (
    <aside
      id="right-sidebar"
      aria-label={tr('Right Sidebar')}
      data-region="rightSidebar"
      data-hidden={!shown}
      style={{ width }}
      className={cx(
        'min-h-0 shrink-0 flex-col border-l border-[var(--rightbar-border)] bg-[var(--bg-rightbar)] text-[var(--rightbar-fg)]',
        shown ? 'flex' : 'hidden',
      )}
    >
      <ErrorBoundary name="Right Sidebar">
        <div className="min-h-0 flex-1 overflow-hidden">
          <ErrorBoundary name="AI Models">
            <AiModelsPanel
              onOpenSettings={() => useShellStore.getState().openSettings('ai')}
              onClose={() => useLayoutStore.getState().togglePanel('rightSidebar')}
            />
          </ErrorBoundary>
        </div>
        <ErrorBoundary name="Spotify">
          <SpotifyWidget />
        </ErrorBoundary>
      </ErrorBoundary>
    </aside>
  )
}
