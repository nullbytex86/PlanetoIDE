/** Integrated terminal (PHASE 4). */
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { statSync } from 'node:fs'
import { win32 } from 'node:path'
import {
  TERMINAL_EVENT,
  TERMINAL_INVOKE,
  TERMINAL_INVOKE_ALLOWLIST,
  TERMINAL_LIMITS,
  type TerminalEventMap,
  type TerminalInvokeMap,
} from '@shared/terminal'
import { failure, success } from '../core/ipc-guard'
import { localize } from '../core/localize'
import type { ToolContext, ToolDomain, ToolWorkspace } from '../core/tool-domain'
import { shellEnvironment } from './environment'
import { createPosixProfileDetector } from './posix-profiles'
import { createProfileDetector, hasWslDistribution, type ResolvedProfile } from './profiles'
import { loadSpawnPty } from './pty'
import { createSessionManager, type SpawnPty } from './sessions'
import { TERMINAL_VALIDATORS } from './validators'

const WSL_PROBE_TIMEOUT_MS = 3000

export interface TerminalDependencies {
  readonly detectProfiles: (root: string) => Promise<readonly ResolvedProfile[]>
  readonly loadSpawn: () => SpawnPty | null
  readonly environment: () => Record<string, string>
  readonly killProcess: (pid: number) => void
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

function probeWsl(file: string): Promise<boolean> {
  return new Promise((resolve) => {
    execFile(
      file,
      ['-l', '-q'],
      // `cwd`: the directory of the program, never the open folder.
      {
        cwd: win32.dirname(file),
        encoding: 'buffer',
        timeout: WSL_PROBE_TIMEOUT_MS,
        windowsHide: true,
      },
      (error, stdout) => resolve(!error && hasWslDistribution(stdout)),
    )
  })
}

function defaultDependencies(): TerminalDependencies {
  return {
    detectProfiles:
      process.platform === 'win32'
        ? createProfileDetector({ env: process.env, isFile, probeWsl })
        : createPosixProfileDetector({ env: process.env, isFile }),
    loadSpawn: loadSpawnPty,
    environment: () => shellEnvironment(process.env),
    killProcess: (pid) => process.kill(pid),
  }
}

const stale = () => failure('STALE_WORKSPACE', 'The folder is no longer open.')

export function createTerminalDomain(
  context: ToolContext<TerminalEventMap>,
  dependencies: TerminalDependencies = defaultDependencies(),
): ToolDomain<TerminalInvokeMap> {
  const manager = createSessionManager({
    emitData: (workspaceId, sessionId, data) =>
      context.emit(TERMINAL_EVENT.data, { workspaceId, sessionId, data }),
    emitExit: (workspaceId, sessionId, exitCode) =>
      context.emit(TERMINAL_EVENT.exit, { workspaceId, sessionId, exitCode }),
    killProcess: dependencies.killProcess,
    createId: randomUUID,
  })
  /** Changes on every close, so that a `create` still in progress starts nothing. */
  let epoch = 0
  /** Sessions being created, which count towards the limit. */
  let creating = 0
  /** Numbers already used in titles, per profile. */
  const titles = new Map<string, number>()

  const onWorkspace = <T>(workspaceId: string, action: (workspace: ToolWorkspace) => T) => {
    const workspace = context.getWorkspace(workspaceId)
    return workspace ? action(workspace) : stale()
  }

  return {
    allowlist: TERMINAL_INVOKE_ALLOWLIST,
    validators: TERMINAL_VALIDATORS,
    handlers: {
      [TERMINAL_INVOKE.listProfiles]: async (workspaceId) => {
        const workspace = context.getWorkspace(workspaceId)
        if (!workspace) return stale()
        const profiles = await dependencies.detectProfiles(workspace.root)
        if (!context.getWorkspace(workspaceId)) return stale()
        return success(
          profiles.map(({ id, label, isDefault }) => ({ id, label: localize(label), isDefault })),
        )
      },

      [TERMINAL_INVOKE.create]: async (workspaceId, profileId, size) => {
        const workspace = context.getWorkspace(workspaceId)
        if (!workspace) return stale()
        if (manager.count + creating >= TERMINAL_LIMITS.sessions) {
          return failure(
            'NOT_AVAILABLE',
            `No more than ${TERMINAL_LIMITS.sessions} terminals can run at once.`,
          )
        }
        creating += 1
        try {
          const started = epoch
          const profiles = await dependencies.detectProfiles(workspace.root)
          if (started !== epoch || !context.getWorkspace(workspaceId)) return stale()
          const profile = profiles.find((candidate) => candidate.id === profileId)
          if (!profile) return failure('NOT_AVAILABLE', 'This shell is not available.')
          const spawn = dependencies.loadSpawn()
          if (!spawn) {
            return failure('NOT_AVAILABLE', 'The terminal component could not be loaded.')
          }
          const number = (titles.get(profile.id) ?? 0) + 1
          try {
            const session = manager.start({
              workspaceId,
              title: localize(profile.label) + (number === 1 ? '' : ` ${number}`),
              spawn,
              file: profile.file,
              args: profile.args,
              cwd: workspace.root,
              env: dependencies.environment(),
              size,
            })
            titles.set(profile.id, number)
            return success(session)
          } catch (error) {
            console.error('The shell could not be started', error)
            return failure('NOT_AVAILABLE', 'The shell could not be started.')
          }
        } finally {
          creating -= 1
        }
      },

      [TERMINAL_INVOKE.write]: (workspaceId, sessionId, data) =>
        onWorkspace(workspaceId, () => manager.write(workspaceId, sessionId, data)),
      [TERMINAL_INVOKE.resize]: (workspaceId, sessionId, size) =>
        onWorkspace(workspaceId, () => manager.resize(workspaceId, sessionId, size)),
      [TERMINAL_INVOKE.acknowledge]: (workspaceId, sessionId, chars) =>
        onWorkspace(workspaceId, () => manager.acknowledge(workspaceId, sessionId, chars)),
      [TERMINAL_INVOKE.close]: (workspaceId, sessionId) =>
        onWorkspace(workspaceId, () => manager.close(workspaceId, sessionId)),
    },

    onWorkspaceClosed: (workspaceId) => {
      epoch += 1
      titles.clear()
      manager.closeWorkspace(workspaceId)
    },
  }
}
