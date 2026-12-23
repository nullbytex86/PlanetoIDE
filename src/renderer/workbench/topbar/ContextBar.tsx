/** Architectural sub-header: existing app icon, PlanetoIDE title and clean layout controls. */
import { MonitorPlay, PanelBottom, PanelLeft, PanelRight } from 'lucide-react'
import logo from '../../assets/brand/logo-small.svg'
import { LayoutPicker } from './LayoutPicker'
import { PanelToggle } from './PanelToggle'
import { tr } from '../../i18n/tr'

const TOGGLES = [
  { panel: 'primarySidebar', name: 'Primary Sidebar', icon: PanelLeft },
  { panel: 'preview', name: 'Live Preview', icon: MonitorPlay },
  { panel: 'bottomPanel', name: 'Bottom Panel', icon: PanelBottom },
  { panel: 'rightSidebar', name: 'Right Sidebar', icon: PanelRight },
] as const

export function ContextBar() {
  return (
    <div
      role="region"
      aria-label={tr('Context Bar')}
      className="border-line bg-sidebar flex h-9 shrink-0 items-center justify-between gap-3 overflow-hidden border-b px-3"
    >
      <div className="flex min-w-0 items-center gap-2">
        <img src={logo} alt="" className="size-5 shrink-0" />
        <h1 className="text-body text-fg truncate font-semibold tracking-tight">PlanetoIDE</h1>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <LayoutPicker />
        <div role="group" aria-label={tr('Layout')} className="app-no-drag flex gap-0.5">
          {TOGGLES.map((toggle) => (
            <PanelToggle key={toggle.panel} {...toggle} />
          ))}
        </div>
      </div>
    </div>
  )
}
