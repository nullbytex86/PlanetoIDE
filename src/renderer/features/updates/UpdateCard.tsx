/** The current update state as a card, used by the notification centre and by the settings. */
import {
  CircleAlert,
  CircleCheck,
  Clock,
  Download,
  ExternalLink,
  Power,
  RefreshCw,
  RotateCcw,
  Sparkles,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { cx } from '../../components/ui/cx'
import { useT } from '../../i18n'
import { tr } from '../../i18n/tr'
import { useSettingsStore } from '../../state/settingsStore'
import { useUpdatesStore } from '../../state/updatesStore'
import { useSnoozed } from './useSnoozed'
import {
  formatBytes,
  formatDate,
  formatDuration,
  remainingSeconds,
  updateErrorMessage,
} from './format'
import { ReleaseNotes } from './ReleaseNotes'

const BUTTON =
  'focus-visible:shadow-focus-inset inline-flex h-7 items-center gap-1.5 rounded-[7px] px-2.5 text-[11.5px] outline-none'

export function ActionButton(props: {
  readonly icon: LucideIcon
  readonly label: string
  readonly primary?: boolean
  readonly disabled?: boolean
  readonly onClick: () => void
}) {
  const Icon = props.icon
  return (
    <button
      type="button"
      disabled={props.disabled}
      onClick={props.onClick}
      className={cx(
        BUTTON,
        'disabled:opacity-50',
        props.primary
          ? 'bg-accent-purple text-on-accent font-semibold hover:opacity-90'
          : 'border-line-control bg-card text-fg hover:bg-hover border font-medium',
      )}
    >
      <Icon aria-hidden="true" className="size-3.5" />
      {props.label}
    </button>
  )
}

function Heading(props: {
  readonly icon: LucideIcon
  readonly title: string
  readonly spin?: boolean
  readonly tone?: 'error' | 'ok'
  readonly children?: ReactNode
}) {
  const Icon = props.icon
  return (
    <div className="flex items-start gap-2">
      <Icon
        aria-hidden="true"
        className={cx(
          'mt-0.5 size-4 shrink-0',
          props.tone === 'error' ? 'text-danger' : 'text-accent-purple',
          props.spin && 'animate-spin motion-reduce:animate-none',
        )}
      />
      <div className="min-w-0 flex-1">
        <p aria-live="polite" className="text-body text-fg font-semibold">
          {props.title}
        </p>
        {props.children}
      </div>
    </div>
  )
}

function ProgressBar({ percent, busy }: { readonly percent: number; readonly busy?: boolean }) {
  const value = Math.round(Math.min(100, Math.max(0, percent)))
  return (
    <div
      role="progressbar"
      aria-label={tr('Update progress')}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      className="bg-input h-1.5 overflow-hidden rounded-full"
    >
      <div
        className={cx(
          'bg-accent-purple h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none',
          busy && 'animate-pulse motion-reduce:animate-none',
        )}
        style={{ width: `${value}%` }}
      />
    </div>
  )
}

function Card({ children }: { readonly children: ReactNode }) {
  const actionError = useUpdatesStore((store) => store.actionError)
  return (
    <section
      aria-label={tr('Update status')}
      className="border-line bg-elevated flex flex-col gap-2.5 rounded-[10px] border p-3"
    >
      {children}
      {actionError !== null && (
        <p role="alert" className="text-caption text-danger">
          {actionError}
        </p>
      )}
    </section>
  )
}

export function UpdateCard() {
  useT()
  const locale = useSettingsStore((store) => store.settings.general.language)
  const state = useUpdatesStore((store) => store.state)
  const { check, download, installNow, installOnQuit, remindLater, openReleasePage, openLogs } =
    useUpdatesStore.getState()
  const { phase, release, progress, error, currentVersion } = state
  const snoozed = useSnoozed(state.remindAt)

  if (!state.supported) {
    return (
      <Card>
        <Heading icon={CircleAlert} title={tr('Updates work in the installed application')}>
          <p className="text-label text-fg-secondary">
            {tr('This copy runs from source. Install PlanetoIDE to receive updates.')}
          </p>
        </Heading>
      </Card>
    )
  }

  const checkAgain = (
    <div className="flex">
      <ActionButton icon={RefreshCw} label={tr('Check for updates')} onClick={() => void check()} />
    </div>
  )

  if (phase === 'checking') {
    return (
      <Card>
        <Heading icon={RefreshCw} spin title={tr('Checking for updates…')} />
      </Card>
    )
  }

  if (phase === 'error' && error !== null) {
    // A failed download keeps the release, so that only the download is repeated.
    const retry = error.during === 'download' && release !== null ? download : check
    return (
      <Card>
        <Heading icon={CircleAlert} tone="error" title={tr('Update error')}>
          <p className="text-label text-fg-secondary">{updateErrorMessage(error.code)}</p>
        </Heading>
        <div className="flex flex-wrap gap-2">
          <ActionButton
            icon={RefreshCw}
            primary
            label={tr('Try again')}
            onClick={() => void retry()}
          />
          <ActionButton
            icon={ExternalLink}
            label={tr('Updater log')}
            onClick={() => void openLogs()}
          />
        </div>
      </Card>
    )
  }

  if (release === null) {
    return (
      <Card>
        {phase === 'up-to-date' ? (
          <Heading icon={CircleCheck} title={tr('You have the latest version')}>
            <p className="text-label text-fg-secondary">PlanetoIDE {currentVersion}</p>
          </Heading>
        ) : (
          <Heading icon={RefreshCw} title={tr('Not checked yet')}>
            <p className="text-label text-fg-secondary">PlanetoIDE {currentVersion}</p>
          </Heading>
        )}
        {checkAgain}
      </Card>
    )
  }

  const title = {
    downloading: tr('Downloading update'),
    verifying: tr('Verifying update'),
    ready: tr('Update ready to install'),
    installing: tr('Closing to install the update…'),
  }[phase as 'downloading' | 'verifying' | 'ready' | 'installing']
  const left =
    progress && remainingSeconds(progress.total, progress.transferred, progress.bytesPerSecond)

  const remindAt =
    state.remindAt !== null && snoozed
      ? new Date(state.remindAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
      : null

  return (
    <Card>
      <Heading
        icon={phase === 'ready' ? CircleCheck : Sparkles}
        title={title ?? tr('New version available')}
      >
        <p className="text-label text-fg-secondary">
          {tr('Version {0} → {1}', currentVersion, release.version)}
        </p>
        <p className="text-label text-fg-secondary">
          {[
            release.publishedAt && formatDate(release.publishedAt, locale),
            release.sizeBytes !== null && formatBytes(release.sizeBytes),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </Heading>

      {phase === 'downloading' && (
        <>
          <ProgressBar percent={progress?.percent ?? 0} />
          <p className="text-caption text-fg-secondary tabular-nums">
            {progress
              ? [
                  `${Math.floor(progress.percent)}%`,
                  `${formatBytes(progress.transferred)} / ${formatBytes(progress.total)}`,
                  `${formatBytes(progress.bytesPerSecond)}/s`,
                  left !== null && tr('{0} left', formatDuration(left ?? 0)),
                ]
                  .filter(Boolean)
                  .join(' · ')
              : tr('Starting the download…')}
          </p>
        </>
      )}
      {phase === 'verifying' && <ProgressBar percent={100} busy />}

      {(phase === 'available' || phase === 'ready') && (
        <div className="border-line max-h-40 overflow-y-auto border-t pt-2">
          <ReleaseNotes notes={release.notes} />
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {phase === 'available' && (
          <ActionButton
            icon={Download}
            primary
            label={tr('Download update')}
            onClick={() => void (state.manual ? openReleasePage() : download())}
          />
        )}
        {phase === 'ready' && (
          <ActionButton
            icon={RotateCcw}
            primary
            label={tr('Restart and update')}
            onClick={() => void installNow()}
          />
        )}
        {(phase === 'available' || phase === 'ready') && (
          <>
            {!state.manual && (
              <ActionButton
                icon={Power}
                label={tr('Install on quit')}
                disabled={phase === 'ready' && state.installOnQuit}
                onClick={() => void installOnQuit()}
              />
            )}
            <ActionButton
              icon={Clock}
              label={tr('Remind me later')}
              disabled={remindAt !== null}
              onClick={() => void remindLater()}
            />
          </>
        )}
        {!state.manual && (
          <ActionButton
            icon={ExternalLink}
            label={tr('Release page')}
            onClick={() => void openReleasePage()}
          />
        )}
      </div>
      {state.manual && (
        <p className="text-caption text-fg-secondary">
          {tr(
            'Download the .dmg from the release page, quit PlanetoIDE and drag the new version to Applications.',
          )}
        </p>
      )}
      {(phase === 'available' || phase === 'ready') && remindAt !== null && (
        <p role="status" className="text-caption text-fg-secondary">
          {tr('You will be reminded at {0}.', remindAt)}
        </p>
      )}
      {phase === 'ready' && state.installOnQuit && (
        <p className="text-caption text-fg-secondary">
          {tr('It will also be installed when you close PlanetoIDE.')}
        </p>
      )}
    </Card>
  )
}
