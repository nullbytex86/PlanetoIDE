/** The preview panel of a mobile app: the app on a phone, or the live test and builds. */
import { useState } from 'react'
import { tr } from '../../i18n/tr'
import { MobileActions } from './MobileActions'
import { PhonePreview } from './PhonePreview'

const TABS = [
  ['preview', 'Phone Preview'],
  ['actions', 'Test and Build'],
] as const

export function MobilePanel({ workspaceId }: { readonly workspaceId: string }) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('preview')

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-line flex shrink-0 gap-1 border-b px-2 py-1">
        {TABS.map(([id, title]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
            className="text-label h-control hover:bg-hover aria-pressed:bg-pressed focus-visible:shadow-focus rounded-sm px-2 font-medium outline-none"
          >
            {tr(title)}
          </button>
        ))}
      </div>
      {tab === 'preview' ? <PhonePreview workspaceId={workspaceId} /> : <MobileActions />}
    </div>
  )
}
