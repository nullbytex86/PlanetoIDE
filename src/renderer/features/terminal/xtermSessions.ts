/**
 * One xterm instance per live session. It outlives the React components, so that switching tabs or
 * hiding the panel keeps the screen and the scrollback.
 */
import { TERMINAL_LIMITS } from '@shared/terminal'
import { FitAddon } from '@xterm/addon-fit'
import { Terminal, type ITheme } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { useTerminalStore } from '../../state/terminalStore'
import { isZenStroke } from './keys'
import { planPaste, type PastePlan } from './paste'
import { tr } from '../../i18n/tr'
import { hasPrimaryModifier, isMac, shortcutLabel } from '../../platform'

export const LEAVE_SHORTCUT = shortcutLabel('Ctrl+Shift+M')

/** What the mounted view does for the session shown in it. */
export interface ViewPorts {
  readonly leave: () => void
  readonly confirmPaste: (plan: PastePlan) => void
}

interface XtermSession {
  readonly terminal: Terminal
  readonly fit: FitAddon
  readonly element: HTMLDivElement
  ports: ViewPorts | null
  /** The user asked for this shell and its emulator has not taken the focus yet. */
  wantsFocus: boolean
  dispose(): void
}

const sessions = new Map<string, XtermSession>()

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

function theme(): ITheme {
  return {
    background: token('--bg-terminal'),
    foreground: token('--text-primary'),
    cursor: token('--accent-purple-soft'),
    cursorAccent: token('--bg-terminal'),
    selectionBackground: token('--border-active'),
    black: token('--bg-elevated'),
    red: token('--status-error'),
    green: token('--accent-green'),
    yellow: token('--accent-yellow'),
    blue: token('--accent-blue'),
    magenta: token('--accent-purple'),
    cyan: token('--accent-cyan'),
    white: token('--text-secondary'),
    brightBlack: token('--text-muted'),
    brightRed: token('--accent-orange'),
    brightGreen: token('--status-success'),
    brightYellow: token('--status-warning'),
    brightBlue: token('--status-info'),
    brightMagenta: token('--accent-pink'),
    brightCyan: token('--syntax-type'),
    brightWhite: token('--text-primary'),
    scrollbarSliderBackground: token('--scrollbar-thumb'),
    scrollbarSliderHoverBackground: token('--scrollbar-thumb-hover'),
    scrollbarSliderActiveBackground: token('--scrollbar-thumb-hover'),
  }
}

function createSession(id: string): XtermSession {
  const fontFamily = token('--family-code')
  const fontSize = Number.parseInt(token('--fs-body'), 10) || 13
  const terminal = new Terminal({
    scrollback: TERMINAL_LIMITS.scrollbackLines,
    theme: theme(),
    fontFamily,
    fontSize,
    minimumContrastRatio: 4.5,
    cursorBlink: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    smoothScrollDuration: 0,
    ...(!isMac && { windowsPty: { backend: 'conpty' as const } }),
    // OSC 8 links open nothing; the default handler would call `window.open`.
    linkHandler: { activate: () => undefined },
  })
  const fit = new FitAddon()
  terminal.loadAddon(fit)
  // OSC 52: programs get no access to the clipboard.
  terminal.parser.registerOscHandler(52, () => true)

  const element = document.createElement('div')
  element.className = 'h-full w-full'

  const session: XtermSession = {
    terminal,
    fit,
    element,
    ports: null,
    wantsFocus: false,
    dispose: () => {
      detach()
      terminal.dispose()
      element.remove()
    },
  }

  terminal.attachCustomKeyEventHandler((event) => {
    // Left to the app: Zen Mode.
    if (isZenStroke(event)) return false
    if (event.altKey) return true
    const key = event.key.toLowerCase()
    if (hasPrimaryModifier(event) && event.shiftKey && key === 'm') {
      if (event.type === 'keydown') {
        event.preventDefault()
        event.stopPropagation()
        session.ports?.leave()
      }
      return false
    }
    if (!event.ctrlKey || event.metaKey) return true
    // Left to the app: the "show terminal" shortcut.
    if (event.code === 'Backquote') return false
    // Copy and paste use Cmd on macOS; every other Ctrl key belongs to the shell.
    if (isMac) return true
    // The browser pastes; the `paste` event below decides what reaches the shell.
    if (key === 'v') return false
    // Ctrl+C copies a selection and interrupts otherwise.
    if (key === 'c' && terminal.hasSelection()) {
      if (event.shiftKey && event.type === 'keydown') {
        event.preventDefault()
        document.execCommand('copy')
      }
      return false
    }
    return true
  })

  element.addEventListener(
    'paste',
    (event) => {
      const text = event.clipboardData?.getData('text/plain') ?? ''
      const plan = planPaste(text)
      if (!plan.needsConfirmation) return
      event.preventDefault()
      event.stopPropagation()
      session.ports?.confirmPaste(plan)
    },
    { capture: true },
  )
  // The next Ctrl+C interrupts again.
  element.addEventListener('copy', () => setTimeout(() => terminal.clearSelection(), 0))

  terminal.onData((data) => useTerminalStore.getState().write(id, data))
  terminal.onResize(({ cols, rows }) => useTerminalStore.getState().resize(id, { cols, rows }))
  const detach = useTerminalStore.getState().attach(id, {
    write: (data, done) => terminal.write(data, done),
  })
  return session
}

export function acquireSession(id: string): XtermSession {
  let session = sessions.get(id)
  if (!session) {
    session = createSession(id)
    sessions.set(id, session)
  }
  return session
}

const clamp = (value: number, minimum: number, maximum: number): number =>
  Math.min(Math.max(value, minimum), maximum)

/** Fits the emulator to its element. Does nothing while the element has no size. */
export function fitSession(session: XtermSession): void {
  const { element, terminal, fit } = session
  if (element.clientWidth === 0 || element.clientHeight === 0) return
  const size = fit.proposeDimensions()
  if (!size || !Number.isFinite(size.cols) || !Number.isFinite(size.rows)) return
  const cols = clamp(size.cols, TERMINAL_LIMITS.minCols, TERMINAL_LIMITS.maxCols)
  const rows = clamp(size.rows, TERMINAL_LIMITS.minRows, TERMINAL_LIMITS.maxRows)
  if (cols !== terminal.cols || rows !== terminal.rows) terminal.resize(cols, rows)
}

/**
 * Spends a pending focus request. A shell takes time to start, so the focus moves only if the user
 * has not gone elsewhere meanwhile: it is nowhere, or still inside the terminal panel.
 */
function takeRequestedFocus(session: XtermSession): void {
  const { terminal, element } = session
  if (!session.wantsFocus || !terminal.element || !element.isConnected) return
  session.wantsFocus = false
  const focused = document.activeElement
  const panel = element.closest('[data-terminal-panel]')
  if (focused === null || focused === document.body || panel?.contains(focused)) terminal.focus()
}

/** To be called only for a shell the user has just asked for. */
export function requestFocus(id: string): void {
  const session = acquireSession(id)
  session.wantsFocus = true
  takeRequestedFocus(session)
}

/** Shows a session in `container`. Returns the removal, which keeps the instance. */
export function showSession(id: string, container: HTMLElement, ports: ViewPorts): () => void {
  const session = acquireSession(id)
  const { terminal, element } = session
  session.ports = ports
  container.appendChild(element)

  let frame = 0
  const layout = () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      if (element.clientWidth === 0 || element.clientHeight === 0) return
      // xterm measures its cells on open, so it is opened only once it is on screen.
      if (!terminal.element) {
        terminal.open(element)
        terminal.textarea?.setAttribute(
          'aria-label',
          tr('Terminal input. Press {0} to leave the terminal.', LEAVE_SHORTCUT),
        )
        // The code font may still be loading; a new value makes xterm measure again.
        const { fontFamily } = terminal.options
        void document.fonts.load(`${terminal.options.fontSize}px ${fontFamily}`).then(() => {
          if (!sessions.has(id)) return
          terminal.options.fontFamily = 'monospace'
          terminal.options.fontFamily = fontFamily
          fitSession(session)
        })
        takeRequestedFocus(session)
      }
      fitSession(session)
    })
  }
  const observer = new ResizeObserver(layout)
  observer.observe(element)
  layout()

  return () => {
    cancelAnimationFrame(frame)
    observer.disconnect()
    session.ports = null
    element.remove()
  }
}

useTerminalStore.subscribe((state, previous) => {
  if (state.tabs === previous.tabs) return
  for (const [id, session] of sessions) {
    if (state.tabs.some((tab) => tab.id === id)) continue
    sessions.delete(id)
    session.dispose()
  }
})
