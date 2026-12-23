/** Stand-ins for sidebar activities arriving in later updates. They show no data of any kind. */
import { EmptyState } from '../components/ui/EmptyState'
import { ACTIVITIES, HUB_SECTIONS } from './activities'
import type { PrimarySidebarContentProps } from './slots'
import { tr } from '../i18n/tr'

export function PrimarySidebarPlaceholder({ activity, hubSection }: PrimarySidebarContentProps) {
  if (activity === 'hub') {
    const section = HUB_SECTIONS[hubSection]
    return (
      <EmptyState
        icon={section.icon}
        title={section.label}
        description={tr('Not available in this version yet.')}
      />
    )
  }
  const entry = ACTIVITIES[activity]
  return (
    <EmptyState
      icon={entry.icon}
      title={entry.label}
      description={tr('Not available in this version yet.')}
    />
  )
}
