/**
 * PTY sessions: output batching, flow control and shutdown. Pure module: `spawn` is injected.
 */
import { TERMINAL_LIMITS } from '@shared/terminal'
import type { OperationResult, TerminalSession, TerminalSize } from '@shared/types'
import { failure, success } from '../core/ipc-guard'

export interface PtyProcess {
  readonly pid: number
  onData(listener: (data: string) => void): { dispose(): void }
  onExit(listener: (event: { exitCode: number }) => void): { dispose(): void }
  write(data: string): void
  resize(cols: number, rows: number): void
  pause(): void
  resume(): void
  kill(): void
}

export type SpawnPty = (
  file: string,
  args: string[],
  options: {
    readonly name: string
    readonly cols: number
    readonly rows: number
    readonly cwd: string
    readonly env: Record<string, string>
  },
) => PtyProcess

export interface SessionPorts {
  readonly emitData: (workspaceId: string, sessionId: string, data: string) => void
  readonly emitExit: (workspaceId: string, sessionId: string, exitCode: number) => void
  /** Last resort for a shell whose `kill()` node-pty keeps queued. */
  readonly killProcess: (pid: number) => void
  readonly createId: () => string
}

export interface StartRequest {
  readonly workspaceId: string
  readonly title: string
  readonly spawn: SpawnPty
  readonly file: string
  readonly args: readonly string[]
  readonly cwd: string
  readonly env: Record<string, string>
  readonly size: TerminalSize
}

/** How long a closed shell without any output is given before its process is killed. */
export const READY_TIMEOUT_MS = 5000

/** How long output is collected before it is sent. */
export const FLUSH_DELAY_MS = 8

interface Session {
  readonly id: string
  readonly workspaceId: string
  readonly pty: PtyProcess
  readonly subscriptions: { dispose(): void }[]
  /** Output not sent yet. */
  pending: string
  timer: ReturnType<typeof setTimeout> | undefined
  /** Sent and not acknowledged, in UTF-16 units. */
  unacknowledged: number
  /** The first `acknowledge` arrived. */
  started: boolean
  paused: boolean
  /** node-pty runs `resize` and `kill` only once the shell has produced output. */
  ready: boolean
  readyTimer: ReturnType<typeof setTimeout> | undefined
  size: TerminalSize | null
  exitCode: number | null
  /** No more events: the folder was closed. */
  silent: boolean
  /** Closed by the renderer: only the exit event is still sent. */
  closed: boolean
}

/** Length of the next chunk; a surrogate pair is never split. */
export function chunkLength(data: string, limit: number): number {
  if (data.length <= limit) return data.length
  const last = data.charCodeAt(limit - 1)
  return last >= 0xd800 && last <= 0xdbff ? limit - 1 : limit
}

const unknownSession = () => failure('NOT_FOUND', 'This terminal session does not exist.')

/** node-pty throws when the process is already gone. */
function ignoreGone(action: () => void): void {
  try {
    action()
  } catch {
    // Nothing is left to do for a process that has ended.
  }
}

export function createSessionManager(ports: SessionPorts) {
  const sessions = new Map<string, Session>()
  /** Closed by the renderer, but the shell has not reported its exit yet. */
  const closing = new Set<Session>()

  const flush = (session: Session): void => {
    clearTimeout(session.timer)
    session.timer = undefined
    if (!session.started) return
    while (session.pending !== '') {
      const length = chunkLength(session.pending, TERMINAL_LIMITS.dataChars)
      const data = session.pending.slice(0, length)
      session.pending = session.pending.slice(length)
      session.unacknowledged += data.length
      ports.emitData(session.workspaceId, session.id, data)
    }
    if (!session.paused && session.unacknowledged > TERMINAL_LIMITS.pauseAboveChars) {
      session.paused = true
      if (session.exitCode === null) ignoreGone(() => session.pty.pause())
    }
  }

  const finish = (session: Session, exitCode: number): void => {
    flush(session)
    for (const subscription of session.subscriptions) subscription.dispose()
    sessions.delete(session.id)
    ports.emitExit(session.workspaceId, session.id, exitCode)
  }

  const receive = (session: Session, data: string): void => {
    if (!session.ready) {
      session.ready = true
      clearTimeout(session.readyTimer)
      // node-pty becomes ready right after this listener; a resize queued before that would
      // throw out of its own event handler if the shell had already exited.
      queueMicrotask(() => {
        const { size } = session
        if (size && !session.closed && session.exitCode === null) {
          ignoreGone(() => session.pty.resize(size.cols, size.rows))
        }
      })
    }
    if (session.closed || session.silent) return
    session.pending += data
    if (session.pending.length >= TERMINAL_LIMITS.dataChars) flush(session)
    else if (session.started) session.timer ??= setTimeout(() => flush(session), FLUSH_DELAY_MS)
  }

  const exited = (session: Session, exitCode: number): void => {
    if (session.exitCode !== null) return
    session.exitCode = exitCode
    clearTimeout(session.readyTimer)
    if (session.closed) {
      closing.delete(session)
      for (const subscription of session.subscriptions) subscription.dispose()
      if (!session.silent) ports.emitExit(session.workspaceId, session.id, exitCode)
      return
    }
    // Releases the pseudoconsole and the worker thread node-pty keeps for it.
    ignoreGone(() => session.pty.kill())
    // Before the first acknowledge nobody listens: the exit waits together with the output.
    if (session.started) finish(session, exitCode)
  }

  const terminate = (session: Session): void => {
    session.closed = true
    session.pending = ''
    clearTimeout(session.timer)
    session.timer = undefined
    sessions.delete(session.id)
    // Already exited: `exited` has released it.
    if (session.exitCode !== null) return
    closing.add(session)
    // node-pty queues `kill` until the first output, which a paused PTY never delivers. Killing
    // the process at once would leave the pseudoconsole and its host behind.
    ignoreGone(() => session.pty.resume())
    ignoreGone(() => session.pty.kill())
    if (!session.ready) {
      session.readyTimer = setTimeout(
        () => ignoreGone(() => ports.killProcess(session.pty.pid)),
        READY_TIMEOUT_MS,
      )
    }
  }

  const find = (workspaceId: string, sessionId: string): Session | undefined => {
    const session = sessions.get(sessionId)
    return session?.workspaceId === workspaceId ? session : undefined
  }

  return {
    get count(): number {
      return sessions.size
    },

    start: (request: StartRequest): TerminalSession => {
      const { workspaceId, title, spawn, file, args, cwd, env, size } = request
      const pty = spawn(file, [...args], {
        name: 'xterm-256color',
        cols: size.cols,
        rows: size.rows,
        cwd,
        env,
      })
      const session: Session = {
        id: ports.createId(),
        workspaceId,
        pty,
        subscriptions: [],
        pending: '',
        timer: undefined,
        unacknowledged: 0,
        started: false,
        paused: false,
        ready: false,
        readyTimer: undefined,
        size: null,
        exitCode: null,
        silent: false,
        closed: false,
      }
      sessions.set(session.id, session)
      session.subscriptions.push(
        pty.onData((data) => receive(session, data)),
        pty.onExit(({ exitCode }) => exited(session, exitCode)),
      )
      // Held until the renderer listens.
      pty.pause()
      return { id: session.id, title }
    },

    write: (workspaceId: string, sessionId: string, data: string): OperationResult => {
      const session = find(workspaceId, sessionId)
      if (!session || session.exitCode !== null) return unknownSession()
      // The shell may have ended between its last output and its exit event.
      ignoreGone(() => session.pty.write(data))
      return success()
    },

    resize: (workspaceId: string, sessionId: string, size: TerminalSize): OperationResult => {
      const session = find(workspaceId, sessionId)
      if (!session) return unknownSession()
      if (session.exitCode !== null) return success()
      if (session.ready) ignoreGone(() => session.pty.resize(size.cols, size.rows))
      else session.size = size
      return success()
    },

    acknowledge: (workspaceId: string, sessionId: string, chars: number): OperationResult => {
      const session = find(workspaceId, sessionId)
      if (!session) return unknownSession()
      if (chars > session.unacknowledged) {
        return failure('INVALID_ARGUMENT', 'More output was acknowledged than was sent.')
      }
      session.unacknowledged -= chars
      if (!session.started) {
        session.started = true
        if (session.exitCode !== null) {
          finish(session, session.exitCode)
          return success()
        }
        ignoreGone(() => session.pty.resume())
        flush(session)
      } else if (session.paused && session.unacknowledged < TERMINAL_LIMITS.resumeBelowChars) {
        session.paused = false
        if (session.exitCode === null) ignoreGone(() => session.pty.resume())
      }
      return success()
    },

    close: (workspaceId: string, sessionId: string): OperationResult => {
      const session = find(workspaceId, sessionId)
      if (!session) return unknownSession()
      terminate(session)
      return success()
    },

    /** Kills everything of one folder. Synchronous; no event is sent afterwards. */
    closeWorkspace: (workspaceId: string): void => {
      for (const session of closing) {
        if (session.workspaceId === workspaceId) session.silent = true
      }
      for (const session of [...sessions.values()]) {
        if (session.workspaceId !== workspaceId) continue
        session.silent = true
        terminate(session)
      }
    },
  }
}
