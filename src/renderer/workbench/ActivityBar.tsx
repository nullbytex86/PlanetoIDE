import { FOOTER_ACTIVITY_IDS, MAIN_ACTIVITY_IDS, type ActivityId } from '@shared/types'
import { cx } from '../components/ui/cx'
import { Tooltip } from '../components/ui/Tooltip'
import { isPanelShown, useLayoutStore } from '../state/layoutStore'
import { ACTIVITIES } from './activities'
import { tr } from '../i18n/tr'

function ActivityButton({ id }: { readonly id: ActivityId }) {
  const current = useLayoutStore((state) => state.layout.activeActivity === id)
  const sidebarShown = useLayoutStore((state) => isPanelShown(state, 'primarySidebar'))
  const select = useLayoutStore((state) => state.selectActivity)
  const active = current && sidebarShown
  const { label, icon: Icon } = ACTIVITIES[id]

  return (
    <Tooltip text={label} side="right">
      <button
        type="button"
        aria-label={label}
        aria-pressed={active}
        onClick={() => select(id)}
        className={cx(
          'size-activity-item flex items-center justify-center rounded-md',
          active
            ? 'bg-selected text-accent-orange'
            : 'text-fg-secondary hover:bg-hover hover:text-fg active:bg-pressed',
        )}
      >
        <Icon aria-hidden="true" className="size-icon-lg" strokeWidth={1.75} />
      </button>
    </Tooltip>
  )
}

export function ActivityBar() {
  return (
    <nav
      aria-label={tr('Activity Bar')}
      className="w-activitybar bg-activitybar border-line flex min-h-0 shrink-0 flex-col items-center justify-between gap-1.5 overflow-x-hidden overflow-y-auto border-r py-3 [scrollbar-width:none]"
    >
      <div className="flex flex-col gap-1.5">
        {MAIN_ACTIVITY_IDS.map((id) => (
          <ActivityButton key={id} id={id} />
        ))}
      </div>
      <div className="flex flex-col gap-1.5">
        {FOOTER_ACTIVITY_IDS.map((id) => (
          <ActivityButton key={id} id={id} />
        ))}
      </div>
    </nav>
  )
}
