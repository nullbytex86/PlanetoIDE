import { Minimize2 } from 'lucide-react'
import { ZEN_SHORTCUT } from '../layout/shortcuts'
import { useLayoutStore } from '../state/layoutStore'
import { WindowControls } from './WindowControls'
import { tr } from '../i18n/tr'

/** Stands in for the title bar in Zen: a drag area, the way out and the window buttons. */
export function ZenBar() {
  const toggleZen = useLayoutStore((state) => state.toggleZen)

  return (
    <header className="app-drag bg-titlebar border-line z-titlebar relative flex h-7 shrink-0 items-center justify-end border-b">
      <button
        type="button"
        data-zen-exit
        title={tr('Exit Zen Mode ({0})', ZEN_SHORTCUT)}
        aria-keyshortcuts="Alt+Shift+Z"
        onClick={toggleZen}
        className="app-no-drag text-label text-fg-secondary hover:bg-hover hover:text-fg focus-visible:shadow-focus-inset mr-2 flex h-full items-center gap-1.5 px-2 outline-none"
      >
        <Minimize2 aria-hidden="true" className="size-icon-sm" />
        {tr('Exit Zen Mode')}
      </button>
      <WindowControls />
    </header>
  )
}
