/**
 * Xcode projects on a Mac: builds the app of the open folder, runs it in the simulator and hands
 * out pictures of its screen. Installed only on macOS. Building runs code of the project (scripts,
 * macros, packages), so the first build of a folder asks.
 */
import { createHash, randomUUID } from 'node:crypto'
import { readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, posix } from 'node:path'
import type { MessageBoxOptions } from 'electron'
import type { OperationResult } from '@shared/types'
import {
  XCODE_APPEARANCES,
  XCODE_EVENT,
  XCODE_INVOKE,
  XCODE_INVOKE_ALLOWLIST,
  type XcodeAppearance,
  type XcodeEventMap,
  type XcodeInvokeMap,
  type XcodeProblem,
  type XcodeState,
} from '@shared/xcode'
import { failure, success } from '../core/ipc-guard'
import { localize } from '../core/localize'
import type { ToolContext, ToolDomain, ToolWorkspace } from '../core/tool-domain'
import { findContainer } from './container'
import {
  parseBuiltApp,
  parseProblems,
  parseSchemes,
  parseSimulators,
  parseXcodeVersion,
  preferredScheme,
} from './parse'
import { findDeveloperDirectory, runTool, type RunTool, type ToolOptions } from './tools'

const XCRUN = '/usr/bin/xcrun'
const XCODEBUILD = '/usr/bin/xcodebuild'
const OPEN = '/usr/bin/open'

const MINUTE = 60_000
const BUILD_TIMEOUT_MS = 30 * MINUTE
/** Reading the project may download its packages; a new simulator prepares itself on first start. */
const PREPARE_TIMEOUT_MS = 10 * MINUTE
const SCREEN_TIMEOUT_MS = 10_000

const UDID = /^[0-9A-F]{8}(?:-[0-9A-F]{4}){3}-[0-9A-F]{12}$/i
const isId = (value: unknown): value is string => typeof value === 'string' && value !== ''
const workspaceOnly = (args: readonly unknown[]): args is [string] =>
  args.length === 1 && isId(args[0])

export interface XcodePorts {
  readonly run: RunTool
  readonly developerDirectory: () => Promise<string | null>
  readonly readPicture: (path: string) => Promise<Buffer>
}

const DEFAULT_PORTS: XcodePorts = {
  run: runTool,
  developerDirectory: () => findDeveloperDirectory(),
  readPicture: (path) => readFile(path),
}

interface Task {
  readonly controller: AbortController
  readonly done: Promise<OperationResult>
}

interface Session {
  readonly workspace: ToolWorkspace
  state: XcodeState
  task: Task | null
  /** The app that was started last; its screen is shown, also while a newer one is built. */
  app: { readonly simulator: string; readonly bundleId: string } | null
  /** A simulator that was started for this folder, so it is shut down with it. */
  booted: string | null
}

const question = (): MessageBoxOptions => ({
  type: 'warning',
  title: 'PlanetoIDE',
  message: localize('Build the app of this folder with Xcode?'),
  detail: localize(
    'A build runs code of the project: its scripts, macros and packages. Build it only if you know where the folder comes from.',
  ),
  buttons: [localize('Build and Run'), localize('Cancel')],
  defaultId: 1,
  cancelId: 1,
  noLink: true,
})

const stale = () => failure('STALE_WORKSPACE', 'The folder is no longer open.')
const cancelled = () => failure('CANCELLED', 'The build was stopped.')
const noXcode = () =>
  failure('NOT_AVAILABLE', 'Xcode was not found. Install it from the App Store and start it once.')
const noProject = () => failure('NOT_FOUND', 'This folder has no Xcode project.')
const notRunning = () => failure('NOT_AVAILABLE', 'The app is not running in a simulator.')

/** @param derivedData the folder of Xcode for build results; its cleanup covers ours too. */
export function createXcodeDomain(
  context: ToolContext<XcodeEventMap>,
  derivedData: string,
  ports: XcodePorts = DEFAULT_PORTS,
): ToolDomain<XcodeInvokeMap> {
  let session: Session | null = null
  /** Roots of folders the user agreed to build, until the IDE is closed. */
  const trusted = new Set<string>()

  const sessionOf = (workspaceId: string): Session | null => {
    const workspace = context.getWorkspace(workspaceId)
    if (workspace === null) return null
    if (session?.workspace.id !== workspaceId) {
      session = {
        workspace,
        state: {
          workspaceId,
          phase: 'idle',
          simulator: null,
          schemes: [],
          scheme: null,
          problems: [],
          error: null,
        },
        task: null,
        app: null,
        booted: null,
      }
    }
    return session
  }

  const update = (target: Session, patch: Partial<XcodeState>): void => {
    target.state = { ...target.state, ...patch }
    if (session === target) context.emit(XCODE_EVENT.state, target.state)
  }

  /** One task at a time: a new one ends the old one and waits for its programs to exit. */
  const replaceTask = (
    target: Session,
    work: (signal: AbortSignal) => Promise<OperationResult>,
  ): Promise<OperationResult> => {
    const previous = target.task
    previous?.controller.abort()
    const controller = new AbortController()
    const start = () => (controller.signal.aborted ? cancelled() : work(controller.signal))
    const done = (previous?.done ?? Promise.resolve()).then(start, start)
    target.task = { controller, done }
    return done
  }

  const toolsOf = (developer: string, defaults: ToolOptions = {}) => {
    const env = { DEVELOPER_DIR: developer }
    return (file: string, args: readonly string[], timeoutMs?: number) =>
      ports.run(file, args, { ...defaults, env, ...(timeoutMs !== undefined && { timeoutMs }) })
  }

  const build = async (
    target: Session,
    container: string,
    simulator: string,
    wanted: string | null,
    signal: AbortSignal,
  ): Promise<OperationResult> => {
    const { root } = target.workspace
    const fail = (
      result: Extract<OperationResult, { ok: false }>,
      problems: readonly XcodeProblem[] = [],
    ): OperationResult => {
      if (signal.aborted) return cancelled()
      update(target, { phase: 'failed', error: result.error.message, problems })
      return result
    }

    update(target, { phase: 'preparing', simulator, error: null, problems: [] })
    const developer = await ports.developerDirectory()
    if (developer === null) return fail(noXcode())
    const path = join(root, ...container.split('/'))
    const tool = toolsOf(developer, { cwd: dirname(path), signal })
    const project = [container.endsWith('.xcworkspace') ? '-workspace' : '-project', path]

    const devices = parseSimulators(
      (await tool(XCRUN, ['simctl', 'list', 'devices', 'available', '-j'])).stdout,
    )
    if (!devices.simulators.some(({ udid }) => udid === simulator)) {
      return fail(failure('NOT_FOUND', 'This simulator is no longer available.'))
    }

    const list = await tool(XCODEBUILD, [...project, '-list', '-json'], PREPARE_TIMEOUT_MS)
    if (signal.aborted) return cancelled()
    const schemes = parseSchemes(list.stdout)
    const scheme =
      wanted !== null && schemes.includes(wanted) ? wanted : preferredScheme(schemes, container)
    if (scheme === null) {
      return fail(
        failure('NOT_FOUND', 'The Xcode project could not be read or has no scheme.'),
        parseProblems(`${list.stdout}\n${list.stderr}`, root),
      )
    }
    update(target, { phase: 'building', schemes, scheme })

    const settings = [
      ...project,
      ...['-scheme', scheme],
      ...['-configuration', 'Debug'],
      ...['-destination', `platform=iOS Simulator,id=${simulator}`],
      ...['-derivedDataPath', derivedDataOf(root)],
    ]
    const built = await tool(XCODEBUILD, [...settings, 'build'], BUILD_TIMEOUT_MS)
    if (signal.aborted) return cancelled()
    const problems = parseProblems(`${built.stdout}\n${built.stderr}`, root)
    if (built.code !== 0) return fail(failure('IO_ERROR', 'The build failed.'), problems)
    const app = parseBuiltApp(
      (await tool(XCODEBUILD, [...settings, '-showBuildSettings', '-json'], PREPARE_TIMEOUT_MS))
        .stdout,
    )
    if (signal.aborted) return cancelled()
    if (app === null) {
      return fail(
        failure('UNSUPPORTED_CONTENT', 'This scheme does not build an iPhone app.'),
        problems,
      )
    }

    update(target, { phase: 'starting', problems })
    if (target.booted !== null && target.booted !== simulator) await shutDown(target, developer)
    if (!devices.booted.has(simulator)) target.booted = simulator
    const steps = [
      // Starts the simulator when it is not running and waits until it is ready.
      ['bootstatus', simulator, '-b'],
      ['install', simulator, app.path],
      ['launch', '--terminate-running-process', simulator, app.bundleId],
    ]
    for (const step of steps) {
      const { code } = await tool(XCRUN, ['simctl', ...step], PREPARE_TIMEOUT_MS)
      if (signal.aborted) return cancelled()
      if (code !== 0) {
        return fail(failure('IO_ERROR', 'The app could not be started in the simulator.'), problems)
      }
    }
    target.app = { simulator, bundleId: app.bundleId }
    update(target, { phase: 'running' })
    return success(undefined)
  }

  const derivedDataOf = (root: string): string => {
    const hash = createHash('sha256').update(root).digest('hex').slice(0, 16)
    return join(derivedData, `PlanetoIDE-${hash}`)
  }

  const shutDown = async (target: Session, developer: string): Promise<void> => {
    if (target.booted === null) return
    await toolsOf(developer)(XCRUN, ['simctl', 'shutdown', target.booted])
    target.booted = null
  }

  const end = (target: Session): Promise<OperationResult> =>
    replaceTask(target, async () => {
      const developer = await ports.developerDirectory()
      if (developer !== null) {
        const { app } = target
        if (app !== null && app.simulator !== target.booted) {
          await toolsOf(developer)(XCRUN, ['simctl', 'terminate', app.simulator, app.bundleId])
        }
        await shutDown(target, developer)
      }
      target.app = null
      update(target, { phase: 'idle', error: null, problems: [] })
      return success(undefined)
    })

  /** `simctl` on the simulator that shows the app. */
  const onSimulator = async (
    workspaceId: string,
    work: (simulator: string, developer: string) => Promise<OperationResult<string> | boolean>,
  ): Promise<OperationResult<string>> => {
    const target = sessionOf(workspaceId)
    if (target === null) return stale()
    if (target.app === null) return notRunning()
    const developer = await ports.developerDirectory()
    if (developer === null) return noXcode()
    const result = await work(target.app.simulator, developer)
    if (typeof result !== 'boolean') return result
    return result ? success('') : failure('IO_ERROR', 'The simulator did not answer.')
  }

  const withoutValue = (result: OperationResult<string>): OperationResult =>
    result.ok ? success(undefined) : result

  return {
    allowlist: XCODE_INVOKE_ALLOWLIST,
    validators: {
      [XCODE_INVOKE.inspect]: workspaceOnly,
      [XCODE_INVOKE.run]: (args): args is [string, string, string | null] =>
        args.length === 3 &&
        isId(args[0]) &&
        typeof args[1] === 'string' &&
        UDID.test(args[1]) &&
        (args[2] === null || (isId(args[2]) && args[2].length <= 200)),
      [XCODE_INVOKE.stop]: workspaceOnly,
      [XCODE_INVOKE.screen]: workspaceOnly,
      [XCODE_INVOKE.setAppearance]: (args): args is [string, XcodeAppearance] =>
        args.length === 2 &&
        isId(args[0]) &&
        XCODE_APPEARANCES.some((appearance) => appearance === args[1]),
      [XCODE_INVOKE.openSimulator]: workspaceOnly,
      [XCODE_INVOKE.openInXcode]: workspaceOnly,
    },
    handlers: {
      [XCODE_INVOKE.inspect]: async (workspaceId) => {
        const target = sessionOf(workspaceId)
        if (target === null) return stale()
        const container = await findContainer(target.workspace.root)
        const developer = container === null ? null : await ports.developerDirectory()
        if (developer === null) return success({ container, xcode: null, simulators: [] })
        const tool = toolsOf(developer)
        const [version, devices] = await Promise.all([
          tool(XCODEBUILD, ['-version']),
          tool(XCRUN, ['simctl', 'list', 'devices', 'available', '-j']),
        ])
        return success({
          container,
          xcode: parseXcodeVersion(version.stdout),
          simulators: parseSimulators(devices.stdout).simulators,
        })
      },

      [XCODE_INVOKE.run]: async (workspaceId, simulator, scheme) => {
        const target = sessionOf(workspaceId)
        if (target === null) return stale()
        const { root } = target.workspace
        const container = await findContainer(root)
        if (container === null) return noProject()
        if (!trusted.has(root)) {
          const answer = await context.confirm(question())
          if (answer === null) return failure('NOT_AVAILABLE', 'Another dialog is already open.')
          if (answer !== 0) return cancelled()
          trusted.add(root)
        }
        // The folder may have been closed while the question was open.
        if (session !== target) return stale()
        return replaceTask(target, (signal) => build(target, container, simulator, scheme, signal))
      },

      [XCODE_INVOKE.stop]: (workspaceId) => {
        const target = sessionOf(workspaceId)
        return target === null ? stale() : end(target)
      },

      [XCODE_INVOKE.screen]: (workspaceId) =>
        onSimulator(workspaceId, async (simulator, developer) => {
          const file = join(tmpdir(), `planetoide-${randomUUID()}.jpeg`)
          try {
            const { code } = await toolsOf(developer)(
              XCRUN,
              ['simctl', 'io', simulator, 'screenshot', '--type=jpeg', file],
              SCREEN_TIMEOUT_MS,
            )
            if (code !== 0) return false
            const picture = await ports.readPicture(file)
            return success(`data:image/jpeg;base64,${picture.toString('base64')}`)
          } finally {
            await rm(file, { force: true })
          }
        }),

      [XCODE_INVOKE.setAppearance]: async (workspaceId, appearance) =>
        withoutValue(
          await onSimulator(workspaceId, async (simulator, developer) => {
            const args = ['simctl', 'ui', simulator, 'appearance', appearance]
            return (await toolsOf(developer)(XCRUN, args)).code === 0
          }),
        ),

      [XCODE_INVOKE.openSimulator]: async (workspaceId) =>
        withoutValue(
          await onSimulator(workspaceId, async (simulator, developer) => {
            const app = posix.join(developer, 'Applications', 'Simulator.app')
            const args = ['-a', app, '--args', '-CurrentDeviceUDID', simulator]
            return (await toolsOf(developer)(OPEN, args)).code === 0
          }),
        ),

      [XCODE_INVOKE.openInXcode]: async (workspaceId) => {
        const target = sessionOf(workspaceId)
        if (target === null) return stale()
        const { root } = target.workspace
        const container = await findContainer(root)
        if (container === null) return noProject()
        const developer = await ports.developerDirectory()
        if (developer === null) return noXcode()
        // `Xcode.app/Contents/Developer`
        const app = posix.dirname(posix.dirname(developer))
        const args = ['-a', app, join(root, ...container.split('/'))]
        const { code } = await toolsOf(developer)(OPEN, args)
        return code === 0
          ? success(undefined)
          : failure('IO_ERROR', 'The project could not be opened in Xcode.')
      },
    },
    onWorkspaceClosed: (workspaceId) => {
      if (session?.workspace.id !== workspaceId) return
      const target = session
      session = null
      if (target.task !== null || target.app !== null) void end(target).catch(() => undefined)
    },
  }
}
