import type { ReleaseHistoryEntry } from '@shared/updates'
import { useEffect, useState } from 'react'
import { tr } from '../../i18n/tr'
import { planeto } from '../../services/planeto'
import { useSettingsStore } from '../../state/settingsStore'
import { formatDate } from './format'
import { ReleaseNotes } from './ReleaseNotes'

/** What changed in every version, read from the changelog that ships with the app. */
export function ReleaseHistory() {
  const locale = useSettingsStore((store) => store.settings.general.language)
  const [history, setHistory] = useState<readonly ReleaseHistoryEntry[] | null>(null)

  useEffect(() => {
    let current = true
    void planeto.updates?.getReleaseHistory().then((result) => {
      if (current) setHistory(result.ok ? result.value : [])
    })
    return () => {
      current = false
    }
  }, [])

  if (history === null) return null
  if (history.length === 0) {
    return <p className="text-label text-fg-secondary">{tr('No release history available.')}</p>
  }
  return (
    <div className="flex flex-col gap-1">
      {history.map((entry, index) => (
        <details key={entry.version} open={index === 0}>
          <summary className="text-label text-fg focus-visible:shadow-focus-inset cursor-pointer rounded-xs py-1 font-semibold outline-none">
            {tr('Version {0}', entry.version)}
            {entry.date && (
              <span className="text-fg-secondary font-normal">
                {' · '}
                {formatDate(entry.date, locale)}
              </span>
            )}
          </summary>
          <div className="pb-2 pl-3.5">
            <ReleaseNotes notes={entry.notes} />
          </div>
        </details>
      ))}
    </div>
  )
}
