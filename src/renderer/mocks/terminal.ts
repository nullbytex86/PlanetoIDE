/**
 * Demo terminal. It starts no process, reads no file and executes nothing: it only answers a few
 * built-in commands with canned text. Replaced by a PTY-backed service in PHASE 4 behind the same
 * `TerminalService` interface.
 */
import type {
  LogEntry,
  LogLevel,
  OperationError,
  OperationResult,
  TerminalService,
  TerminalSize,
} from '@shared/types'

export const DEMO_PROMPT = 'demo>'
/** ANSI "erase display" plus "cursor home", as a real shell sends it for `clear`. */
export const CLEAR_SEQUENCE = '\u001b[2J\u001b[H'

const MAX_LINE_LENGTH = 500
const MAX_HISTORY = 100

const BANNER: readonly string[] = [
  'PlanetoIDE demo terminal. No shell is connected and no command is executed.',
  "Type 'help' to list the built-in demo commands.",
]

const HELP: readonly string[] = [
  'Built-in demo commands:',
  '  help      Show this list',
  '  about     Explain what this demo is',
  '  history   List the lines entered in this session',
  '  clear     Clear the screen (also: cls)',
  'Anything else is not executed.',
]

const ABOUT: readonly string[] = [
  'This is a visual preview of the terminal. There is no PowerShell, CMD or WSL process behind it.',
  'Real terminal sessions arrive in Phase 4.',
]

interface DemoSession {
  input: string
  /** The previous character was `\r`, so a following `\n` belongs to the same Enter. */
  afterReturn: boolean
  readonly history: string[]
  /** Output produced before anyone listened. */
  pending: string
  readonly dataListeners: Set<(data: string) => void>
  readonly exitListeners: Set<(exitCode: number) => void>
}

function failure(code: OperationError['code'], message: string): OperationResult<never> {
  return { ok: false, error: { code, message } }
}

const SUCCESS: OperationResult = { ok: true, value: undefined }

function isValidSize({ cols, rows }: TerminalSize): boolean {
  return Number.isInteger(cols) && Number.isInteger(rows) && cols > 0 && rows > 0
}

function toOutput(lines: readonly string[]): string {
  return lines.map((line) => `${line}\r\n`).join('')
}

function emit(session: DemoSession, data: string): void {
  if (session.dataListeners.size === 0) {
    session.pending += data
    return
  }
  for (const listener of session.dataListeners) listener(data)
}

function run(session: DemoSession): void {
  const line = session.input
  const command = line.trim()
  session.input = ''
  const echo = `${DEMO_PROMPT} ${line}`

  if (command) {
    session.history.push(command)
    if (session.history.length > MAX_HISTORY) session.history.shift()
  }

  switch (command.toLowerCase()) {
    case '':
      emit(session, toOutput([echo]))
      return
    case 'clear':
    case 'cls':
      emit(session, CLEAR_SEQUENCE)
      return
    case 'help':
      emit(session, toOutput([echo, ...HELP]))
      return
    case 'about':
      emit(session, toOutput([echo, ...ABOUT]))
      return
    case 'history':
      emit(
        session,
        toOutput([echo, ...session.history.map((entry, index) => `  ${index + 1}  ${entry}`)]),
      )
      return
    default:
      emit(
        session,
        toOutput([
          echo,
          'Not executed: command execution is not available in this preview.',
          "Type 'help' to list the built-in demo commands.",
        ]),
      )
  }
}

function receive(session: DemoSession, data: string): void {
  for (const char of data) {
    const afterReturn = session.afterReturn
    session.afterReturn = char === '\r'
    if (char === '\r' || (char === '\n' && !afterReturn)) {
      run(session)
    } else if (char === '\u007f' || char === '\b') {
      session.input = session.input.slice(0, -1)
    } else if (char === '\u0003') {
      session.input = ''
    } else if (char >= ' ' && session.input.length < MAX_LINE_LENGTH) {
      session.input += char
    }
  }
}

export function createDemoTerminalService(): TerminalService {
  const sessions = new Map<string, DemoSession>()
  let created = 0

  const unknownSession = () => failure('NOT_FOUND', 'This terminal session does not exist.')

  return {
    availability: { state: 'demo', reason: 'No commands are executed.' },

    createSession: (size) => {
      if (!isValidSize(size)) {
        return Promise.resolve(failure('INVALID_ARGUMENT', 'Invalid terminal size.'))
      }
      created += 1
      const id = `demo-terminal-${created}`
      sessions.set(id, {
        input: '',
        afterReturn: false,
        history: [],
        pending: toOutput(BANNER),
        dataListeners: new Set(),
        exitListeners: new Set(),
      })
      return Promise.resolve({ ok: true, value: { id, title: 'Demo' } })
    },

    write: (sessionId, data) => {
      const session = sessions.get(sessionId)
      if (!session) return Promise.resolve(unknownSession())
      receive(session, data)
      return Promise.resolve(SUCCESS)
    },

    resize: (sessionId, size) => {
      if (!sessions.has(sessionId)) return Promise.resolve(unknownSession())
      if (!isValidSize(size)) {
        return Promise.resolve(failure('INVALID_ARGUMENT', 'Invalid terminal size.'))
      }
      return Promise.resolve(
        failure('NOT_AVAILABLE', 'The demo terminal has no process to resize.'),
      )
    },

    closeSession: (sessionId) => {
      const session = sessions.get(sessionId)
      if (!session) return Promise.resolve(unknownSession())
      sessions.delete(sessionId)
      for (const listener of session.exitListeners) listener(0)
      session.dataListeners.clear()
      session.exitListeners.clear()
      return Promise.resolve(SUCCESS)
    },

    onData: (sessionId, listener) => {
      const session = sessions.get(sessionId)
      if (!session) return () => undefined
      session.dataListeners.add(listener)
      if (session.pending) {
        const { pending } = session
        session.pending = ''
        listener(pending)
      }
      return () => {
        session.dataListeners.delete(listener)
      }
    },

    onExit: (sessionId, listener) => {
      const session = sessions.get(sessionId)
      if (!session) return () => undefined
      session.exitListeners.add(listener)
      return () => {
        session.exitListeners.delete(listener)
      }
    },
  }
}

const LOADED_AT = Date.now()

function notice(id: string, level: LogLevel, text: string): LogEntry {
  return { id, level, text, timestamp: LOADED_AT, source: 'demo' }
}

export const DEMO_OUTPUT_LOG: readonly LogEntry[] = [
  notice('output-empty', 'info', 'No build or task has run.'),
  notice('output-phase', 'info', 'Build and task output is not available in this preview.'),
]

export const DEMO_DEBUG_LOG: readonly LogEntry[] = [
  notice('debug-empty', 'info', 'No debug session is running.'),
  notice('debug-phase', 'info', 'Debugging and expression evaluation are not available yet.'),
]
