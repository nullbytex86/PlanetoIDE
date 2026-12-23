import type { TerminalProfileId } from '@shared/terminal'
import { Plus, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { cx } from '../../components/ui/cx'
import { IconButton } from '../../components/ui/IconButton'
import { planeto } from '../../services/planeto'
import { useTerminalStore } from '../../state/terminalStore'
import type { PastePlan } from './paste'
import { acquireSession, LEAVE_SHORTCUT, requestFocus, showSession } from './xtermSessions'
import { tr } from '../../i18n/tr'

const BUTTON =
  'text-label text-fg hover:bg-hover active:bg-pressed focus-visible:shadow-focus-inset border-line-strong rounded-sm border px-2 py-0.5 outline-none'

interface PendingPaste {
  readonly sessionId: string
  readonly plan: PastePlan
}

/** The terminal of a folder on disk. */
export function LiveTerminal({ active }: { readonly active: boolean }) {
  const workspaceId = useTerminalStore((state) => state.workspaceId)
  const profiles = useTerminalStore((state) => state.profiles)
  const tabs = useTerminalStore((state) => state.tabs)
  const activeId = useTerminalStore((state) => state.activeId)
  const errorMessage = useTerminalStore((state) => state.errorMessage)
  const isCreating = useTerminalStore((state) => state.isCreating)
  const { start, createSession, closeSession, selectSession } = useTerminalStore.getState()

  const [chosen, setChosen] = useState<TerminalProfileId | null>(null)
  const [paste, setPaste] = useState<PendingPaste | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const activeTabRef = useRef<HTMLButtonElement>(null)
  const available = planeto.terminal !== undefined
  const profileId = chosen ?? profiles.find((profile) => profile.isDefault)?.id ?? ''

  useEffect(() => {
    if (active) void start()
  }, [active, workspaceId, start])

  // Every session gets an emulator, also one that finished starting while another is shown.
  useEffect(() => {
    for (const tab of tabs) acquireSession(tab.id)
  }, [tabs])

  const leave = useCallback(() => activeTabRef.current?.focus(), [])

  useEffect(() => {
    const container = containerRef.current
    if (!container || activeId === null) return
    return showSession(activeId, container, {
      leave,
      confirmPaste: (plan) => setPaste({ sessionId: activeId, plan }),
    })
  }, [activeId, leave])

  // The only way to a shell, reached from buttons alone.
  const startShell = async () => {
    const id = await createSession(profileId === '' ? undefined : profileId)
    if (id !== null) requestFocus(id)
  }

  const focusActive = () => {
    if (activeId !== null) acquireSession(activeId).terminal.focus()
  }

  const finishPaste = (accepted: boolean) => {
    if (!paste) return
    setPaste(null)
    if (!tabs.some((tab) => tab.id === paste.sessionId)) return
    const { terminal } = acquireSession(paste.sessionId)
    if (accepted) terminal.paste(paste.plan.text)
    terminal.focus()
  }

  const handlePasteKeys = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    finishPaste(false)
  }

  if (!available) {
    return (
      <p role="alert" className="text-body text-fg-secondary px-3 py-2">
        {tr('The terminal is not available in this build.')}
      </p>
    )
  }

  return (
    <div data-terminal-panel className="flex h-full min-h-0 flex-col">
      <div className="h-control text-label short:h-6 flex shrink-0 items-center gap-2 pr-1 pl-1">
        <ul
          aria-label={tr('Terminal sessions')}
          className="flex min-w-0 items-center gap-1 overflow-x-auto"
        >
          {tabs.map((tab) => {
            const selected = tab.id === activeId
            const label =
              tab.exitCode === null ? tab.title : tr('{0} exited ({1})', tab.title, tab.exitCode)
            return (
              <li
                key={tab.id}
                className={cx('flex shrink-0 items-center rounded-sm', selected && 'bg-selected')}
              >
                <button
                  ref={selected ? activeTabRef : undefined}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    selectSession(tab.id)
                    if (selected) focusActive()
                  }}
                  className={cx(
                    'focus-visible:shadow-focus-inset rounded-sm px-2 py-0.5 font-mono outline-none',
                    selected ? 'text-fg' : 'text-fg-secondary hover:text-fg',
                  )}
                >
                  {label}
                </button>
                <IconButton
                  label={tr('Close terminal {0}', tab.title)}
                  icon={X}
                  onClick={() => closeSession(tab.id)}
                  className="size-6"
                />
              </li>
            )
          })}
        </ul>
        <select
          aria-label={tr('Shell for new terminals')}
          value={profileId}
          disabled={profiles.length === 0}
          onChange={(event) =>
            setChosen(profiles.find((profile) => profile.id === event.target.value)?.id ?? null)
          }
          className="bg-input text-fg border-line focus-visible:shadow-focus-inset ml-auto shrink-0 rounded-sm border px-1 outline-none"
        >
          {profiles.map((profile) => (
            <option key={profile.id} value={profile.id}>
              {profile.label}
            </option>
          ))}
        </select>
        <IconButton
          label={tr('New terminal')}
          icon={Plus}
          disabled={isCreating || profiles.length === 0}
          onClick={() => void startShell()}
          className="short:h-6"
        />
        <span className="text-fg-muted text-caption shrink-0">
          {LEAVE_SHORTCUT} {tr('leaves')}
        </span>
      </div>

      {errorMessage !== null && (
        <p role="alert" className="text-label text-error shrink-0 px-3">
          {errorMessage}
        </p>
      )}

      {paste !== null && (
        <div
          role="alertdialog"
          aria-label={tr('Confirm paste')}
          onKeyDown={handlePasteKeys}
          className="border-line text-label text-fg flex shrink-0 items-center gap-2 border-y px-3 py-1"
        >
          <span className="min-w-0 flex-1 truncate">
            {paste.plan.lines > 1 &&
              tr('Pasting {0} lines may run commands at once. ', paste.plan.lines)}
            {paste.plan.removedControls && tr('Control characters will be removed.')}
          </span>
          <button type="button" autoFocus className={BUTTON} onClick={() => finishPaste(false)}>
            {tr('Cancel')}
          </button>
          <button type="button" className={BUTTON} onClick={() => finishPaste(true)}>
            {tr('Paste')}
          </button>
        </div>
      )}

      {tabs.length === 0 && (
        <div className="text-body text-fg-secondary flex flex-wrap items-center gap-2 px-3 py-2">
          <p>{isCreating ? tr('Starting the shell…') : tr('No terminal is open.')}</p>
          {!isCreating && (
            <button
              type="button"
              className={BUTTON}
              disabled={profiles.length === 0}
              onClick={() => void startShell()}
            >
              {tr('Start terminal')}
            </button>
          )}
        </div>
      )}
      <div ref={containerRef} className="bg-terminal min-h-0 flex-1 overflow-hidden pl-3" />
    </div>
  )
}
