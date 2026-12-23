import type { HideablePanelId } from '@shared/types'
import type { LucideIcon } from 'lucide-react'
import { IconButton } from '../../components/ui/IconButton'
import { PANEL_SHORTCUTS } from '../../layout/shortcuts'
import { isPanelOnScreen, useLayoutStore } from '../../state/layoutStore'
import { tr } from '../../i18n/tr'

interface PanelToggleProps {
  readonly panel: HideablePanelId
  readonly name: string
  readonly icon: LucideIcon
}

/** `data-panel-toggle` marks where the focus goes when the panel holding it gets hidden. */
export function PanelToggle({ panel, name, icon }: PanelToggleProps) {
  const onScreen = useLayoutStore((state) => isPanelOnScreen(state, panel))
  const toggle = useLayoutStore((state) => state.togglePanel)

  return (
    <IconButton
      label={tr(name)}
      tooltip={`${onScreen ? tr('Hide') : tr('Show')} ${tr(name)} (${PANEL_SHORTCUTS[panel]})`}
      icon={icon}
      aria-pressed={onScreen}
      className="aria-pressed:after:left-2 aria-pressed:after:right-2 relative aria-pressed:after:absolute aria-pressed:after:bottom-0.5 aria-pressed:after:h-0.5 aria-pressed:after:rounded-full aria-pressed:after:bg-current"
      data-panel-toggle={panel}
      onClick={() => toggle(panel)}
    />
  )
}
