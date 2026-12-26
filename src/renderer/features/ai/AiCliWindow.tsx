import type { AiCliSession, AiProviderId } from '@shared/ai'
import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { ArrowLeft, Plus, RotateCw, X } from 'lucide-react'
import { useEffect, useRef, type DragEvent } from 'react'
import { cx } from '../../components/ui/cx'
import { IconButton } from '../../components/ui/IconButton'
import { useT } from '../../i18n'
import { tr } from '../../i18n/tr'
import { planeto } from '../../services/planeto'
import {
  extractClipboardImages,
  formatCliImagePath,
  handleCliKeyEvent,
  imageFileToDataUrl,
  sanitizeCliPaste,
} from './cliClipboard'
import { ProviderIcon } from './ProviderIcon'

export interface ActiveCliTab extends AiCliSession {
  readonly exited: boolean
  readonly exitCode?: number
}

interface MountedTerminal {
  readonly terminal: Terminal
  readonly fit: FitAddon
  readonly host: HTMLDivElement
}

const TERMINALS = new Map<string, MountedTerminal>()
let listenersBound = false
const EXIT_CALLBACKS = new Set<(sessionId: string, exitCode: number) => void>()

function ensureGlobalListeners(): void {
  if (listenersBound || !planeto.ai) return
  listenersBound = true
  planeto.ai.onCliData(({ sessionId, data }) => {
    TERMINALS.get(sessionId)?.terminal.write(data)
  })
  planeto.ai.onCliExit(({ sessionId, exitCode }) => {
    const entry = TERMINALS.get(sessionId)
    if (entry) {
      entry.terminal.writeln(`\r\n\x1b[90m[${tr('Session ended · code {0}', exitCode)}]\x1b[0m`)
    }
    for (const cb of EXIT_CALLBACKS) cb(sessionId, exitCode)
  })
}

export function subscribeCliExit(cb: (sessionId: string, exitCode: number) => void): () => void {
  ensureGlobalListeners()
  EXIT_CALLBACKS.add(cb)
  return () => EXIT_CALLBACKS.delete(cb)
}

export function disposeCliTerminal(sessionId: string): void {
  const entry = TERMINALS.get(sessionId)
  if (!entry) return
  TERMINALS.delete(sessionId)
  entry.terminal.dispose()
  entry.host.remove()
}

async function pasteImagesIntoCli(
  sessionId: string,
  terminal: Terminal,
  files: readonly File[],
): Promise<void> {
  if (!planeto.ai || files.length === 0) return
  const paths: string[] = []
  for (const file of files) {
    const dataUrl = await imageFileToDataUrl(file)
    if (!dataUrl) continue
    const result = await planeto.ai.saveCliImage(sessionId, dataUrl)
    if (result.ok) paths.push(formatCliImagePath(result.value.path))
  }
  if (paths.length > 0 && TERMINALS.has(sessionId)) {
    terminal.paste(`${paths.join(' ')} `)
    terminal.focus()
  }
}

function getOrCreateTerminal(sessionId: string): MountedTerminal {
  ensureGlobalListeners()
  const existing = TERMINALS.get(sessionId)
  if (existing) return existing

  const host = document.createElement('div')
  host.className = 'h-full w-full'

  const terminal = new Terminal({
    cursorBlink: true,
    fontFamily: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace",
    fontSize: 12.5,
    lineHeight: 1.32,
    scrollback: 5000,
    allowProposedApi: false,
    windowsPty: { backend: 'conpty' },
    linkHandler: { activate: () => undefined },
    theme: {
      background: '#111216',
      foreground: '#F4F4F6',
      cursor: '#BC93FF',
      cursorAccent: '#111216',
      selectionBackground: 'rgba(188, 147, 255, 0.28)',
      black: '#1A1B21',
      brightBlack: '#666978',
      red: '#EF4444',
      brightRed: '#F87171',
      green: '#22C55E',
      brightGreen: '#4ADE80',
      yellow: '#EAB308',
      brightYellow: '#FACC15',
      blue: '#60A5FA',
      brightBlue: '#93C5FD',
      magenta: '#BC93FF',
      brightMagenta: '#D8B4FE',
      cyan: '#22D3EE',
      brightCyan: '#67E8F9',
      white: '#E4E6EB',
      brightWhite: '#FFFFFF',
    },
  })

  const fit = new FitAddon()
  terminal.loadAddon(fit)
  terminal.parser?.registerOscHandler(52, () => true)
  terminal.open(host)

  terminal.onData((data) => {
    void planeto.ai?.writeCli(sessionId, data)
  })

  terminal.attachCustomKeyEventHandler((event) =>
    handleCliKeyEvent(
      event,
      () => terminal.hasSelection(),
      () => {
        document.execCommand('copy')
      },
    ),
  )

  host.addEventListener(
    'paste',
    (event) => {
      const text = event.clipboardData?.getData('text/plain') ?? ''
      const images = extractClipboardImages(event.clipboardData)
      if (images.length > 0 && text.trim() === '') {
        event.preventDefault()
        event.stopPropagation()
        void pasteImagesIntoCli(sessionId, terminal, images)
        return
      }
      if (text.length === 0) return
      event.preventDefault()
      event.stopPropagation()
      const clean = sanitizeCliPaste(text)
      if (clean.length > 0) terminal.paste(clean)
    },
    { capture: true },
  )

  // Clear selection after native copy completes so the next Ctrl+C interrupts again.
  host.addEventListener('copy', () => setTimeout(() => terminal.clearSelection(), 0))

  const mounted: MountedTerminal = { terminal, fit, host }
  TERMINALS.set(sessionId, mounted)
  return mounted
}

export interface AiCliWindowProps {
  readonly sessions: readonly ActiveCliTab[]
  readonly activeSessionId: string
  readonly onSelectSession: (sessionId: string) => void
  readonly onBack: () => void
  readonly onRestart: (sessionId: string) => void
  /** Opens another chat of the same provider next to the current one. */
  readonly onNewSession: (providerId: AiProviderId) => void
  /** A chat is being started. */
  readonly starting: boolean
  readonly onCloseSession: (sessionId: string) => void
}

export function AiCliWindow({
  sessions,
  activeSessionId,
  onSelectSession,
  onBack,
  onRestart,
  onNewSession,
  starting,
  onCloseSession,
}: AiCliWindowProps) {
  const t = useT()
  const containerRef = useRef<HTMLDivElement>(null)
  const active = sessions.find((s) => s.sessionId === activeSessionId) ?? sessions[0]

  useEffect(() => {
    if (!active || !containerRef.current) return
    const container = containerRef.current
    const mounted = getOrCreateTerminal(active.sessionId)
    container.replaceChildren(mounted.host)

    const syncFit = () => {
      try {
        mounted.fit.fit()
        void planeto.ai?.resizeCli(active.sessionId, mounted.terminal.cols, mounted.terminal.rows)
      } catch {
        // Ignore fit errors during panel transitions.
      }
    }

    const frame = requestAnimationFrame(() => {
      syncFit()
      mounted.terminal.focus()
    })

    const observer = new ResizeObserver(syncFit)
    observer.observe(container)

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      if (mounted.host.parentElement === container) {
        container.removeChild(mounted.host)
      }
    }
  }, [active])

  if (!active) return null

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (event.dataTransfer.types.includes('Files')) event.preventDefault()
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    const images = extractClipboardImages(event.dataTransfer)
    if (images.length === 0) return
    event.preventDefault()
    const mounted = TERMINALS.get(active.sessionId)
    if (mounted) void pasteImagesIntoCli(active.sessionId, mounted.terminal, images)
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#111216]">
      {/* CLI Header: Back to Providers + Active CLI Identity + Restart & Close */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-[rgba(255,255,255,0.08)] bg-[#15161B] px-2.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[7px] px-2 text-[12px] font-medium text-[#999BA8] transition-colors hover:bg-[rgba(255,255,255,0.08)] hover:text-[#F4F4F6]"
          >
            <ArrowLeft aria-hidden="true" className="size-3.5" />
            <span>{t('ai.backToProviders')}</span>
          </button>

          <span aria-hidden="true" className="h-4 w-px bg-[rgba(255,255,255,0.08)]" />

          <div className="flex min-w-0 items-center gap-2 pl-1">
            <ProviderIcon providerId={active.providerId} size={18} />
            <span className="truncate text-[13px] font-semibold text-[#F4F4F6]">
              {active.label}
            </span>
            <span
              aria-hidden="true"
              className={cx(
                'size-2 shrink-0 rounded-full',
                active.exited ? 'bg-[#999BA8]/50' : 'bg-[#22C55E]',
              )}
            />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <IconButton
            label={t('ai.newChat')}
            tooltip={t('ai.newChat')}
            icon={Plus}
            disabled={starting}
            onClick={() => onNewSession(active.providerId)}
            className="size-7 rounded-[7px] text-[#999BA8] hover:bg-[rgba(255,255,255,0.08)] hover:text-[#F4F4F6]"
          />
          <IconButton
            label={t('ai.restartCli')}
            tooltip={t('ai.restartCli')}
            icon={RotateCw}
            onClick={() => onRestart(active.sessionId)}
            className="size-7 rounded-[7px] text-[#999BA8] hover:bg-[rgba(255,255,255,0.08)] hover:text-[#F4F4F6]"
          />
          <IconButton
            label={t('ai.closeCli')}
            tooltip={t('ai.closeCli')}
            icon={X}
            onClick={() => onCloseSession(active.sessionId)}
            className="size-7 rounded-[7px] text-[#999BA8] hover:bg-[rgba(255,255,255,0.08)] hover:text-[#F4F4F6]"
          />
        </div>
      </div>

      {/* Multi-session switcher when more than one AI CLI is open */}
      {sessions.length > 1 && (
        <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-[rgba(255,255,255,0.08)] bg-[#111216] px-2.5 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {sessions.map((s) => {
            const isCurrent = s.sessionId === active.sessionId
            return (
              <button
                key={s.sessionId}
                type="button"
                onClick={() => onSelectSession(s.sessionId)}
                className={cx(
                  'inline-flex h-6 shrink-0 items-center gap-1.5 rounded-[6px] border px-2 text-[11px] font-medium transition-colors',
                  isCurrent
                    ? 'border-[#BC93FF]/50 bg-[#BC93FF]/12 text-[#F4F4F6]'
                    : 'border-[rgba(255,255,255,0.08)] bg-[#1A1B21] text-[#999BA8] hover:text-[#F4F4F6]',
                )}
              >
                <ProviderIcon providerId={s.providerId} size={13} />
                <span>{s.label}</span>
              </button>
            )
          })}
        </div>
      )}

      {/* Embedded xterm.js interactive CLI surface */}
      <div
        ref={containerRef}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        className="min-h-0 flex-1 overflow-hidden bg-[#111216] px-2.5 py-2"
      />
    </div>
  )
}
