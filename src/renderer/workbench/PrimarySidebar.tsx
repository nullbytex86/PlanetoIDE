import { HUB_SECTION_IDS } from '@shared/types'
import { Badge } from '../components/ui/Badge'
import { cx } from '../components/ui/cx'
import { ErrorBoundary } from '../components/ui/ErrorBoundary'
import { useT, type TranslationKey } from '../i18n'
import { isPanelShown, useLayoutStore } from '../state/layoutStore'
import { ActivityBar } from './ActivityBar'
import { HUB_SECTIONS } from './activities'
import { slots } from './slots'
import { useProject } from './useProject'

function HubList() {
  const selected = useLayoutStore((state) => state.hubSection)
  const select = useLayoutStore((state) => state.setHubSection)

  return (
    <ul className="border-line mx-3 mt-2 flex shrink-0 flex-col gap-1 border-b pb-3">
      {HUB_SECTION_IDS.map((id) => {
        const { label, icon: Icon, iconClass } = HUB_SECTIONS[id]
        const current = id === selected
        return (
          <li key={id}>
            <button
              type="button"
              aria-current={current ? 'true' : undefined}
              onClick={() => select(id)}
              className={cx(
                'h-row text-body text-fg flex w-full items-center gap-2.5 rounded-sm px-2.5 text-left',
                current ? 'bg-selected font-semibold' : 'hover:bg-hover active:bg-pressed',
              )}
            >
              <Icon
                aria-hidden="true"
                className={cx('size-icon-md shrink-0', iconClass)}
                strokeWidth={1.75}
              />
              <span className="truncate">{label}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export function PrimarySidebar({ width }: { readonly width: number }) {
  const t = useT()
  const shown = useLayoutStore((state) => isPanelShown(state, 'primarySidebar'))
  const zen = useLayoutStore((state) => state.layout.zen)
  const activity = useLayoutStore((state) => state.layout.activeActivity)
  const hubSection = useLayoutStore((state) => state.hubSection)
  const { PrimarySidebarContent } = slots
  const project = useProject()
  const activityLabel = t(`activity.${activity}` as TranslationKey)

  return (
    <div data-hidden={zen} className={cx('min-h-0 shrink-0', zen ? 'hidden' : 'flex')}>
      <ActivityBar />
      <aside
        id="primary-sidebar"
        aria-label={activityLabel}
        data-region="primarySidebar"
        data-hidden={!shown}
        style={{ width }}
        className={cx(
          'border-line min-h-0 flex-col border-r bg-[#111216]',
          shown ? 'flex' : 'hidden',
        )}
      >
        {activity !== 'explorer' && (
          <div className="shrink-0 px-4 pt-3">
            <h2 className="text-heading truncate font-semibold">{activityLabel}</h2>
            <p className="text-label text-fg-muted mt-1 flex items-center gap-1.5">
              <span className="truncate">{project.name}</span>
              {project.source === 'demo' && <Badge kind="Demo" />}
            </p>
          </div>
        )}
        <ErrorBoundary name="Explorer">
          {activity === 'hub' && <HubList />}
          <div className="min-h-0 flex-1 overflow-hidden">
            <PrimarySidebarContent activity={activity} hubSection={hubSection} />
          </div>
        </ErrorBoundary>
      </aside>
    </div>
  )
}
