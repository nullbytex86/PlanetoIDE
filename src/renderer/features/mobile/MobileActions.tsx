/** Live test and builds of a mobile app, shown in the preview panel. */
import { Hammer, QrCode, Smartphone } from 'lucide-react'
import { tr } from '../../i18n/tr'
import { MOBILE_ACTIONS, useMobileStore, type MobileAction } from '../../state/mobileStore'

const ACTIONS = [
  ['phone', QrCode],
  ['android', Smartphone],
  ['buildApk', Hammer],
  ['buildIos', Hammer],
] as const

export function MobileActions() {
  const platforms = useMobileStore((state) => state.platforms)
  const offered = ({ platform }: (typeof MOBILE_ACTIONS)[MobileAction]) =>
    platform === null || platforms.includes(platform)

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-4">
      <p className="text-body text-fg-secondary">
        {tr(
          'Install Expo Go on your phone, use the same Wi-Fi as this computer and scan the QR code from the terminal. The app reloads on every save.',
        )}
      </p>
      {ACTIONS.filter(([action]) => offered(MOBILE_ACTIONS[action])).map(([action, Icon]) => (
        <div key={action} className="flex flex-col gap-1">
          <button
            type="button"
            onClick={() => void useMobileStore.getState().run(action)}
            className={
              action === 'phone'
                ? 'bg-accent-purple text-on-accent text-body h-control-lg focus-visible:shadow-focus flex items-center justify-center gap-2 rounded-sm px-4 font-medium outline-none'
                : 'border-line text-body h-control-lg hover:bg-hover active:bg-pressed focus-visible:shadow-focus flex items-center justify-center gap-2 rounded-sm border px-4 font-medium outline-none'
            }
          >
            <Icon aria-hidden="true" className="size-4" strokeWidth={1.5} />
            {tr(MOBILE_ACTIONS[action].title)}
          </button>
          <code className="text-label text-fg-muted break-all">
            {MOBILE_ACTIONS[action].command}
          </code>
        </div>
      ))}
      <p className="text-label text-fg-muted">
        {tr(
          'Requires Node.js. Builds need an Expo account, and for iPhone also an Apple Developer account.',
        )}
      </p>
    </div>
  )
}
