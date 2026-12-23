/** The notification centre: application updates and, in development, rebuilding from source. */
import {
  Bell,
  ChevronRight,
  CircleCheck,
  Hammer,
  History,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../../components/ui/cx'
import { Tooltip } from '../../components/ui/Tooltip'
import { ReleaseHistory } from '../../features/updates/ReleaseHistory'
import { ActionButton, UpdateCard } from '../../features/updates/UpdateCard'
import { useT } from '../../i18n'
import { tr } from '../../i18n/tr'
import { useSnoozed } from '../../features/updates/useSnoozed'
import { useUpdatesStore } from '../../state/updatesStore'
import { useShellStore } from '../commands/shellStore'

export function NotificationBell() {
  useT()
  const state = useUpdatesStore((store) => store.state)
  const loaded = useUpdatesStore((store) => store.loaded)
  const { load, installNow, rebuildLocal, relaunch } = useUpdatesStore.getState()

  const [anchor, setAnchor] = useState<{ top: number; right: number } | null>(null)
  const [toastClosedFor, setToastClosedFor] = useState<string | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  // The dialog is rendered at the end of the document: without this, Tab would not reach it.
  const focusDialog = useCallback((node: HTMLDivElement | null) => node?.focus(), [])
  const snoozed = useSnoozed(state.remindAt)

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (anchor === null) return
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent) {
        if (event.key === 'Escape') {
          setAnchor(null)
          buttonRef.current?.focus()
        }
        return
      }
      const target = event.target as Element
      if (!target.closest('[data-notifications-popover]') && !buttonRef.current?.contains(target)) {
        setAnchor(null)
      }
    }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', close)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', close)
    }
  }, [anchor])

  const { phase, developer, completed, release } = state
  const attention =
    loaded &&
    ((!snoozed && (phase === 'available' || phase === 'ready' || phase === 'error')) ||
      developer?.pendingRestart === true)
  const showToast =
    phase === 'ready' && !snoozed && release !== null && toastClosedFor !== release.version
  const label = tr('Notifications and updates')

  const toggle = () => {
    const rect = buttonRef.current?.getBoundingClientRect()
    setAnchor(
      anchor !== null || !rect
        ? null
        : { top: rect.bottom + 6, right: Math.max(8, window.innerWidth - rect.right) },
    )
  }

  return (
    <>
      <Tooltip text={label} side="bottom">
        <button
          ref={buttonRef}
          type="button"
          aria-label={label}
          aria-haspopup="dialog"
          aria-expanded={anchor !== null}
          onClick={toggle}
          className={cx(
            'app-no-drag relative mr-1 flex size-7 items-center justify-center rounded-[7px] text-[#999BA8]',
            'focus-visible:shadow-focus-inset outline-none hover:bg-[#1A1B21] hover:text-[#F4F4F6]',
            anchor !== null && 'bg-[#1A1B21] text-[#F4F4F6]',
          )}
        >
          <Bell aria-hidden="true" className="size-4" />
          {attention && (
            <span
              data-testid="notification-dot"
              aria-hidden="true"
              className="absolute top-1 right-1 size-1.5 rounded-full bg-[#BC93FF]"
            />
          )}
        </button>
      </Tooltip>

      {anchor !== null &&
        createPortal(
          <div
            data-notifications-popover
            ref={focusDialog}
            tabIndex={-1}
            role="dialog"
            aria-label={label}
            style={anchor}
            className="shadow-popover z-popover border-line-strong bg-popover text-fg app-no-drag fixed flex max-h-[min(34rem,80vh)] w-[370px] flex-col gap-2 overflow-y-auto rounded-[12px] border p-3 outline-none *:shrink-0"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-body font-semibold">{label}</h2>
              <button
                type="button"
                onClick={() => {
                  setAnchor(null)
                  useShellStore.getState().openSettings('updates')
                }}
                className="text-caption text-fg-secondary hover:text-fg focus-visible:shadow-focus-inset rounded-xs px-1 outline-none"
              >
                {tr('Update settings')}
              </button>
            </div>

            {completed && (
              <div className="border-line bg-elevated flex items-start gap-2 rounded-[10px] border p-3">
                <CircleCheck
                  aria-hidden="true"
                  className="text-accent-purple mt-0.5 size-4 shrink-0"
                />
                <div>
                  <p className="text-body font-semibold">{tr('Update completed')}</p>
                  <p className="text-label text-fg-secondary">
                    {tr('Version {0} → {1}', completed.from, completed.to)}
                  </p>
                </div>
              </div>
            )}

            {(state.supported || !developer) && <UpdateCard />}

            {developer && (
              <div className="border-line bg-elevated flex flex-col gap-2 rounded-[10px] border p-3">
                <div className="flex items-start gap-2">
                  <Sparkles
                    aria-hidden="true"
                    className="text-accent-purple mt-0.5 size-4 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-body font-semibold">{tr('Development build')}</p>
                    <p className="text-label text-fg-secondary">
                      {developer.isSelfProject
                        ? tr('The source folder of this app is open and can be rebuilt.')
                        : tr('Open the source folder of this app to rebuild it from here.')}
                    </p>
                  </div>
                </div>
                {developer.error && (
                  <p role="alert" className="text-caption text-danger break-words">
                    {developer.error}
                  </p>
                )}
                <div className="flex gap-2">
                  {developer.pendingRestart ? (
                    <ActionButton
                      icon={RotateCcw}
                      primary
                      label={tr('Restart now')}
                      onClick={() => void relaunch()}
                    />
                  ) : (
                    <ActionButton
                      icon={Hammer}
                      label={developer.rebuilding ? tr('Building…') : tr('Rebuild from source')}
                      disabled={!developer.isSelfProject || developer.rebuilding}
                      onClick={() => void rebuildLocal()}
                    />
                  )}
                </div>
              </div>
            )}

            <div className="border-line bg-elevated rounded-[10px] border p-3">
              <button
                type="button"
                aria-expanded={historyOpen}
                onClick={() => setHistoryOpen(!historyOpen)}
                className="text-body focus-visible:shadow-focus-inset flex w-full items-center gap-2 rounded-xs font-semibold outline-none"
              >
                <History aria-hidden="true" className="text-accent-purple size-4 shrink-0" />
                <span className="flex-1 text-left">{tr('Release history')}</span>
                <ChevronRight
                  aria-hidden="true"
                  className={cx('size-3.5 shrink-0', historyOpen && 'rotate-90')}
                />
              </button>
              {historyOpen && (
                <div className="mt-2">
                  <ReleaseHistory />
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}

      {showToast &&
        createPortal(
          <div
            role="status"
            className="shadow-popover z-toast border-line-strong bg-popover text-fg fixed right-4 bottom-10 flex max-w-sm items-center gap-3 rounded-[10px] border px-3.5 py-2.5"
          >
            <Sparkles aria-hidden="true" className="text-accent-purple size-5 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-body font-semibold">{tr('Update ready to install')}</p>
              <p className="text-caption text-fg-secondary">PlanetoIDE {release.version}</p>
            </div>
            <ActionButton
              icon={RotateCcw}
              primary
              label={tr('Restart and update')}
              onClick={() => void installNow()}
            />
            <button
              type="button"
              aria-label={tr('Dismiss')}
              onClick={() => setToastClosedFor(release.version)}
              className="text-fg-secondary hover:text-fg"
            >
              <X aria-hidden="true" className="size-3.5" />
            </button>
          </div>,
          document.body,
        )}
    </>
  )
}
