import { Info, Minimize2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Badge } from '../components/ui/Badge'
import { isDesktop, planeto } from '../services/planeto'
import { useLayoutStore } from '../state/layoutStore'
import { slots } from './slots'
import { useProject } from './useProject'
import { tr } from '../i18n/tr'

function useAppVersion(): string | null {
  const [version, setVersion] = useState<string | null>(null)
  useEffect(() => {
    let current = true
    planeto.app
      .getInfo()
      .then((result) => {
        if (current && result.ok) setVersion(result.value.version)
      })
      // The version is optional information; the status bar works without it.
      .catch(() => {})
    return () => {
      current = false
    }
  }, [])
  return version
}

export function StatusBar() {
  const version = useAppVersion()
  const project = useProject()
  const maximized = useLayoutStore((state) => state.layout.maximized !== null)
  const simplified = useLayoutStore((state) => Object.values(state.autoHidden).some(Boolean))
  const restore = useLayoutStore((state) => state.restoreMaximized)
  const { StatusBarItems } = slots

  return (
    <footer
      aria-label={tr('Status Bar')}
      className="h-statusbar bg-statusbar border-line text-caption text-fg-secondary flex shrink-0 items-stretch justify-between overflow-hidden border-t whitespace-nowrap"
    >
      <div className="flex min-w-0 items-center overflow-hidden">
        <span className="flex min-w-0 items-center gap-1.5 px-2">
          <span className="truncate">{project.name}</span>
          {project.source === 'demo' && <Badge kind="Demo" />}
        </span>
        {simplified && (
          <span className="flex items-center gap-1 px-2">
            <Info aria-hidden="true" className="size-icon-sm" />
            {tr('Compact layout')}
          </span>
        )}
        {maximized && (
          <button
            type="button"
            onClick={restore}
            className="hover:bg-hover focus-visible:shadow-focus-inset flex h-full items-center gap-1 px-2 outline-none"
          >
            <Minimize2 aria-hidden="true" className="size-icon-sm" />
            {tr('Restore layout')}
          </button>
        )}
      </div>
      <div className="flex shrink-0 items-center">
        <StatusBarItems />
        <span className="px-2 max-[1440px]:hidden">
          {isDesktop ? tr('Desktop') : tr('Browser preview')}
          {version !== null && ` · v${version}`}
        </span>
      </div>
    </footer>
  )
}
