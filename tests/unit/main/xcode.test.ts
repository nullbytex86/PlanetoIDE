/** Xcode projects on macOS, with the tools of Apple replaced by recorded answers. */
import { mkdir, readdir, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createXcodeDomain, type XcodePorts } from '../../../src/main/xcode'
import { findContainer } from '../../../src/main/xcode/container'
import {
  parseBuiltApp,
  parseProblems,
  parseSchemes,
  parseSimulators,
  parseXcodeVersion,
  preferredScheme,
} from '../../../src/main/xcode/parse'
import {
  findDeveloperDirectory,
  type RunTool,
  type ToolOptions,
  type ToolRun,
} from '../../../src/main/xcode/tools'
import type { ToolContext, ToolWorkspace } from '../../../src/main/core/tool-domain'
import { XCODE_INVOKE, type XcodeEventMap, type XcodeState } from '../../../src/shared/xcode'
import { removeTemporaryDirectories, temporaryDirectory } from './temp-directory'

vi.mock('electron', () => ({}))
afterAll(removeTemporaryDirectories)

const PHONE = '11111111-1111-1111-1111-111111111111'
const OLD_PHONE = '22222222-2222-2222-2222-222222222222'
const PAD = '33333333-3333-3333-3333-333333333333'
const DEVELOPER = '/Applications/Xcode.app/Contents/Developer'

const devices = (state = 'Shutdown') =>
  JSON.stringify({
    devices: {
      'com.apple.CoreSimulator.SimRuntime.iOS-17-5': [
        { udid: OLD_PHONE, name: 'iPhone 15', state: 'Shutdown', isAvailable: true },
      ],
      'com.apple.CoreSimulator.SimRuntime.iOS-18-0': [
        { udid: PAD, name: 'iPad Pro', state: 'Shutdown', isAvailable: true },
        { udid: PHONE, name: 'iPhone 16', state, isAvailable: true },
        { udid: 'x', name: 'iPhone gone', state: 'Shutdown', isAvailable: false },
      ],
      'com.apple.CoreSimulator.SimRuntime.watchOS-11-0': [
        { udid: 'w', name: 'Apple Watch', state: 'Shutdown', isAvailable: true },
      ],
    },
  })

const schemes = (...names: string[]) => JSON.stringify({ project: { schemes: names } })
const settings = JSON.stringify([
  {
    buildSettings: {
      PLATFORM_NAME: 'iphonesimulator',
      TARGET_BUILD_DIR: '/data/Build/Products/Debug-iphonesimulator',
      WRAPPER_NAME: 'Hello.app',
      PRODUCT_BUNDLE_IDENTIFIER: 'com.example.hello',
    },
  },
])

describe('reading the answers of the tools', () => {
  it('finds the version', () => {
    expect(parseXcodeVersion('Xcode 16.2\nBuild version 16C5032a\n')).toBe('16.2')
    expect(parseXcodeVersion('xcode-select: error')).toBeNull()
  })

  it('lists iPhones before iPads and new systems first', () => {
    const { simulators, booted } = parseSimulators(devices('Booted'))
    expect(simulators.map(({ name, runtime }) => `${name} ${runtime}`)).toEqual([
      'iPhone 16 iOS 18.0',
      'iPhone 15 iOS 17.5',
      'iPad Pro iOS 18.0',
    ])
    expect([...booted]).toEqual([PHONE])
    expect(parseSimulators('not JSON').simulators).toEqual([])
  })

  it('finds the schemes after the messages about packages', () => {
    expect(parseSchemes(`Resolve Package Graph\n${schemes('A', 'B')}`)).toEqual(['A', 'B'])
    expect(parseSchemes(JSON.stringify({ workspace: { schemes: ['W'] } }))).toEqual(['W'])
    expect(parseSchemes('')).toEqual([])
  })

  it('prefers the scheme of the project over its packages', () => {
    expect(preferredScheme(['Pods-Hello', 'Hello'], 'ios/Hello.xcworkspace')).toBe('Hello')
    expect(preferredScheme(['HelloTests', 'Main'], 'Hello.xcodeproj')).toBe('Main')
    expect(preferredScheme([], 'Hello.xcodeproj')).toBeNull()
  })

  it('finds the built app, but not one for another platform', () => {
    expect(parseBuiltApp(settings)).toEqual({
      path: '/data/Build/Products/Debug-iphonesimulator/Hello.app',
      bundleId: 'com.example.hello',
    })
    expect(parseBuiltApp(settings.replace('iphonesimulator', 'macosx'))).toBeNull()
    expect(parseBuiltApp('')).toBeNull()
  })

  it('lists each problem once, errors first', () => {
    const output = [
      '/work/App/View.swift:3:5: warning: unused variable',
      '/work/App/View.swift:7:12: error: cannot find "x" in scope',
      '/work/App/View.swift:7:12: error: cannot find "x" in scope',
      '/other/Lib.swift:1:1: error: outside the folder',
      'xcodebuild: error: Unable to find a destination',
      '    let error: String',
    ].join('\n')
    expect(parseProblems(output, '/work')).toEqual([
      {
        path: 'App/View.swift',
        line: 7,
        column: 12,
        severity: 'error',
        message: 'cannot find "x" in scope',
      },
      { path: null, line: 1, column: 1, severity: 'error', message: 'outside the folder' },
      {
        path: null,
        line: 1,
        column: 1,
        severity: 'error',
        message: 'Unable to find a destination',
      },
      {
        path: 'App/View.swift',
        line: 3,
        column: 5,
        severity: 'warning',
        message: 'unused variable',
      },
    ])
  })
})

describe('findDeveloperDirectory', () => {
  const selected =
    (stdout: string, code = 0) =>
    () =>
      Promise.resolve({ code, stdout, stderr: '' })
  const only = (path: string) => (candidate: string) => Promise.resolve(candidate === path)

  it('takes the selected Xcode', async () => {
    const beta = '/Applications/Xcode-beta.app/Contents/Developer'
    expect(await findDeveloperDirectory(selected(`${beta}\n`), only(beta))).toBe(beta)
  })

  it('looks past the command line tools', async () => {
    const tools = selected('/Library/Developer/CommandLineTools\n')
    expect(await findDeveloperDirectory(tools, only(DEVELOPER))).toBe(DEVELOPER)
    expect(await findDeveloperDirectory(tools, () => Promise.resolve(false))).toBeNull()
  })
})

describe('findContainer', () => {
  it('prefers a workspace and looks one level deep', async () => {
    const root = await temporaryDirectory()
    expect(await findContainer(root)).toBeNull()
    await mkdir(join(root, 'node_modules', 'Lib.xcodeproj'), { recursive: true })
    await writeFile(join(root, 'file.xcodeproj'), '')
    expect(await findContainer(root)).toBeNull()
    await mkdir(join(root, 'ios', 'App.xcodeproj'), { recursive: true })
    expect(await findContainer(root)).toBe('ios/App.xcodeproj')
    await mkdir(join(root, 'ios', 'App.xcworkspace'))
    expect(await findContainer(root)).toBe('ios/App.xcworkspace')
    await mkdir(join(root, 'Own.xcodeproj'))
    expect(await findContainer(root)).toBe('Own.xcodeproj')
  })
})

describe('the domain', () => {
  let root: string
  let states: XcodeState[]
  let calls: { readonly line: string; readonly options: ToolOptions | undefined }[]
  /** By the first part of a command that matches. */
  let answers: [part: string, answer: Partial<ToolRun> | (() => Promise<ToolRun>)][]
  let confirm: ReturnType<typeof vi.fn<ToolContext<XcodeEventMap>['confirm']>>
  let open: boolean

  const run: RunTool = (file, args, options) => {
    const line = [basename(file), ...args].join(' ')
    calls.push({ line, options })
    const answer = answers.find(([part]) => line.includes(part))?.[1] ?? {}
    if (typeof answer === 'function') return answer()
    return Promise.resolve({ code: 0, stdout: '', stderr: '', ...answer })
  }

  beforeEach(async () => {
    root = await temporaryDirectory()
    await mkdir(join(root, 'Hello.xcodeproj'))
    states = []
    calls = []
    open = true
    confirm = vi.fn<ToolContext<XcodeEventMap>['confirm']>(() => Promise.resolve(0))
    answers = [
      ['-version', { stdout: 'Xcode 16.2' }],
      ['simctl list', { stdout: devices() }],
      ['-list', { stdout: schemes('Hello') }],
      ['-showBuildSettings', { stdout: settings }],
    ]
  })

  const setup = (ports: Partial<XcodePorts> = {}) => {
    const context: ToolContext<XcodeEventMap> = {
      getWorkspace: (id) => (open && id === 'w' ? ({ id, root } as ToolWorkspace) : null),
      emit: (_channel, state) => void states.push(state as XcodeState),
      confirm,
      trash: () => Promise.reject(new Error('not used')),
    }
    const { handlers, validators, onWorkspaceClosed } = createXcodeDomain(context, '/derived', {
      run,
      developerDirectory: () => Promise.resolve(DEVELOPER),
      readPicture: () => Promise.resolve(Buffer.from('picture')),
      ...ports,
    })
    return { handlers, validators, onWorkspaceClosed }
  }
  const lines = () => calls.map(({ line }) => line)
  const phases = () => states.map(({ phase }) => phase)

  it('inspects without asking and without reading the project', async () => {
    const { handlers } = setup()
    expect(await handlers[XCODE_INVOKE.inspect]('w')).toMatchObject({
      ok: true,
      value: { container: 'Hello.xcodeproj', xcode: '16.2', simulators: [{ udid: PHONE }, {}, {}] },
    })
    expect(confirm).not.toHaveBeenCalled()
    expect(lines().some((line) => line.includes('-project'))).toBe(false)
    expect(calls.every(({ options }) => options?.env?.['DEVELOPER_DIR'] === DEVELOPER)).toBe(true)
  })

  it('reports a Mac without Xcode', async () => {
    const { handlers } = setup({ developerDirectory: () => Promise.resolve(null) })
    expect(await handlers[XCODE_INVOKE.inspect]('w')).toEqual({
      ok: true,
      value: { container: 'Hello.xcodeproj', xcode: null, simulators: [] },
    })
    expect(await handlers[XCODE_INVOKE.run]('w', PHONE, null)).toMatchObject({
      error: { code: 'NOT_AVAILABLE' },
    })
    expect(states.at(-1)?.phase).toBe('failed')
  })

  it('builds, starts the simulator and launches the app, asking once', async () => {
    const { handlers } = setup()
    expect(await handlers[XCODE_INVOKE.run]('w', PHONE, null)).toMatchObject({ ok: true })
    expect(phases()).toEqual(['preparing', 'building', 'starting', 'running'])
    expect(states.at(-1)).toMatchObject({ scheme: 'Hello', simulator: PHONE, error: null })
    const steps = lines().slice(-3)
    expect(steps).toEqual([
      `xcrun simctl bootstatus ${PHONE} -b`,
      `xcrun simctl install ${PHONE} /data/Build/Products/Debug-iphonesimulator/Hello.app`,
      `xcrun simctl launch --terminate-running-process ${PHONE} com.example.hello`,
    ])
    await handlers[XCODE_INVOKE.run]('w', PHONE, null)
    expect(confirm).toHaveBeenCalledTimes(1)
  })

  it('runs nothing when the question is declined', async () => {
    confirm.mockResolvedValueOnce(1)
    const { handlers } = setup()
    expect(await handlers[XCODE_INVOKE.run]('w', PHONE, null)).toMatchObject({
      error: { code: 'CANCELLED' },
    })
    expect(calls).toEqual([])
  })

  it('runs nothing when the folder was closed during the question', async () => {
    const { handlers, onWorkspaceClosed } = setup()
    confirm.mockImplementationOnce(() => {
      onWorkspaceClosed('w')
      return Promise.resolve(0)
    })
    expect(await handlers[XCODE_INVOKE.run]('w', PHONE, null)).toMatchObject({
      error: { code: 'STALE_WORKSPACE' },
    })
    expect(calls).toEqual([])
  })

  it('shows the errors of a failed build and does not launch', async () => {
    answers.unshift([' build', { code: 65, stdout: 'ld: error: symbol not found' }])
    const { handlers } = setup()
    expect((await handlers[XCODE_INVOKE.run]('w', PHONE, null)).ok).toBe(false)
    expect(states.at(-1)).toMatchObject({
      phase: 'failed',
      problems: [{ severity: 'error', message: 'symbol not found' }],
    })
    expect(lines().some((line) => line.includes('simctl install'))).toBe(false)
  })

  it('ignores a scheme that the project does not have', async () => {
    const { handlers } = setup()
    await handlers[XCODE_INVOKE.run]('w', PHONE, 'Other')
    expect(states.at(-1)?.scheme).toBe('Hello')
  })

  it('ends a build when a new one starts', async () => {
    let started: () => void = () => undefined
    const building = new Promise<void>((resolve) => (started = resolve))
    answers.unshift([
      ' build',
      () =>
        new Promise((resolve) => {
          const signal = calls.at(-1)?.options?.signal
          signal?.addEventListener('abort', () => resolve({ code: null, stdout: '', stderr: '' }))
          started()
        }),
    ])
    const { handlers } = setup()
    const first = handlers[XCODE_INVOKE.run]('w', PHONE, null)
    await building
    answers.shift()
    const second = handlers[XCODE_INVOKE.run]('w', PHONE, null)
    expect(await first).toMatchObject({ error: { code: 'CANCELLED' } })
    expect(await second).toMatchObject({ ok: true })
    expect(phases()).not.toContain('failed')
  })

  it('hands out the screen only while an app runs and leaves no file', async () => {
    const { handlers } = setup()
    expect(await handlers[XCODE_INVOKE.screen]('w')).toMatchObject({ ok: false })
    await handlers[XCODE_INVOKE.run]('w', PHONE, null)
    expect(await handlers[XCODE_INVOKE.screen]('w')).toEqual({
      ok: true,
      value: `data:image/jpeg;base64,${Buffer.from('picture').toString('base64')}`,
    })
    expect(await readdir(root)).toEqual(['Hello.xcodeproj'])
  })

  it('shuts down only a simulator it started', async () => {
    const { handlers } = setup()
    await handlers[XCODE_INVOKE.run]('w', PHONE, null)
    await handlers[XCODE_INVOKE.stop]('w')
    expect(lines().at(-1)).toBe(`xcrun simctl shutdown ${PHONE}`)
    expect(states.at(-1)?.phase).toBe('idle')

    answers.unshift(['simctl list', { stdout: devices('Booted') }])
    await handlers[XCODE_INVOKE.run]('w', PHONE, null)
    await handlers[XCODE_INVOKE.stop]('w')
    expect(lines().at(-1)).toBe(`xcrun simctl terminate ${PHONE} com.example.hello`)
  })

  it('cleans up after a closed folder without telling the renderer', async () => {
    const { handlers, onWorkspaceClosed } = setup()
    await handlers[XCODE_INVOKE.run]('w', PHONE, null)
    const told = states.length
    open = false
    onWorkspaceClosed('w')
    await vi.waitFor(() => expect(lines().at(-1)).toBe(`xcrun simctl shutdown ${PHONE}`))
    expect(states).toHaveLength(told)
    expect(await handlers[XCODE_INVOKE.inspect]('w')).toMatchObject({
      error: { code: 'STALE_WORKSPACE' },
    })
  })

  it('opens the project with the Xcode it found', async () => {
    const { handlers } = setup()
    expect((await handlers[XCODE_INVOKE.openInXcode]('w')).ok).toBe(true)
    expect(lines()).toEqual([`open -a /Applications/Xcode.app ${join(root, 'Hello.xcodeproj')}`])
  })

  it('validates arguments', () => {
    const { validators } = setup()
    const run = validators[XCODE_INVOKE.run]
    expect(run(['w', PHONE, null])).toBe(true)
    expect(run(['w', PHONE, 'Hello'])).toBe(true)
    expect(run(['w', '--help', null])).toBe(false)
    expect(run(['w', PHONE, 'x'.repeat(201)])).toBe(false)
    expect(validators[XCODE_INVOKE.setAppearance](['w', 'dark'])).toBe(true)
    expect(validators[XCODE_INVOKE.setAppearance](['w', 'blue'])).toBe(false)
  })
})
