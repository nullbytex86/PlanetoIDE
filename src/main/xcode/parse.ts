/** Reading what the tools of Xcode print. Pure module. */
import { posix } from 'node:path'
import type { XcodeProblem, XcodeSimulator } from '@shared/xcode'

const MAX_PROBLEMS = 100

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** Version from `xcodebuild -version`. */
export function parseXcodeVersion(output: string): string | null {
  return /^Xcode (\d+(?:\.\d+)*)/m.exec(output)?.[1] ?? null
}

const versionOf = (runtime: string): number[] => (runtime.match(/\d+/g) ?? []).map(Number)

function compareVersions(left: string, right: string): number {
  const [a, b] = [versionOf(left), versionOf(right)]
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0)
    if (difference !== 0) return difference
  }
  return 0
}

/** iPhones and iPads from `simctl list devices available -j`; `booted` are the running ones. */
export function parseSimulators(output: string): {
  readonly simulators: readonly XcodeSimulator[]
  readonly booted: ReadonlySet<string>
} {
  const booted = new Set<string>()
  const simulators: XcodeSimulator[] = []
  for (const [identifier, list] of Object.entries(record(record(parsed(output))['devices']))) {
    const version = /\.iOS-(\d+(?:-\d+)*)$/.exec(identifier)?.[1]
    if (version === undefined || !Array.isArray(list)) continue
    for (const entry of list) {
      const { udid, name, state, isAvailable } = record(entry)
      if (typeof udid !== 'string' || typeof name !== 'string' || isAvailable === false) continue
      simulators.push({ udid, name, runtime: `iOS ${version.replaceAll('-', '.')}` })
      if (state === 'Booted') booted.add(udid)
    }
  }
  const isPhone = (simulator: XcodeSimulator) => simulator.name.startsWith('iPhone')
  // Stable: within one group the order of Xcode stays.
  simulators.sort(
    (left, right) =>
      Number(isPhone(right)) - Number(isPhone(left)) ||
      compareVersions(right.runtime, left.runtime),
  )
  return { simulators, booted }
}

/** Schemes from `xcodebuild -list -json`, of a project or a workspace. */
export function parseSchemes(output: string): readonly string[] {
  // Messages about packages may come before the answer.
  const root = record(parsed(output.slice(Math.max(0, output.indexOf('{')))))
  const { schemes } = record(root['workspace'] ?? root['project'])
  return Array.isArray(schemes) ? schemes.filter((name) => typeof name === 'string') : []
}

/** The scheme named like the project, otherwise the first that is not one of its packages. */
export function preferredScheme(schemes: readonly string[], container: string): string | null {
  const name = posix.basename(container).replace(/\.[^.]+$/, '')
  return (
    schemes.find((scheme) => scheme === name) ??
    schemes.find((scheme) => !/(tests?|-package|^pods\b.*)$/i.test(scheme)) ??
    schemes[0] ??
    null
  )
}

export interface BuiltApp {
  readonly path: string
  readonly bundleId: string
}

/** The app from `xcodebuild -showBuildSettings -json`. */
export function parseBuiltApp(output: string): BuiltApp | null {
  const targets = parsed(output.slice(Math.max(0, output.indexOf('['))))
  if (!Array.isArray(targets)) return null
  for (const target of targets) {
    const settings = record(record(target)['buildSettings'])
    const directory = settings['TARGET_BUILD_DIR']
    const wrapper = settings['WRAPPER_NAME']
    const bundleId = settings['PRODUCT_BUNDLE_IDENTIFIER']
    if (settings['PLATFORM_NAME'] !== 'iphonesimulator') continue
    if (typeof directory !== 'string' || typeof wrapper !== 'string') continue
    if (typeof bundleId !== 'string' || !wrapper.endsWith('.app')) continue
    return { path: posix.join(directory, wrapper), bundleId }
  }
  return null
}

const LOCATED = /^(\/.+?):(\d+):(?:(\d+):)? (?:fatal )?(error|warning): (.+)$/
const PLAIN = /^(?:[\w .-]+: )?(error|warning): (.+)$/

/** Errors first. The same one is often printed for every architecture, so each comes once. */
export function parseProblems(output: string, root: string): readonly XcodeProblem[] {
  const found = new Map<string, XcodeProblem>()
  for (const line of output.split(/\r?\n/)) {
    const located = LOCATED.exec(line)
    const plain = located === null ? PLAIN.exec(line) : null
    const [file, severity, message] = located
      ? [located[1], located[4], located[5]]
      : [undefined, plain?.[1], plain?.[2]]
    if (message === undefined) continue
    const inside = file !== undefined && file.startsWith(`${root}/`)
    const problem: XcodeProblem = {
      path: inside ? file.slice(root.length + 1) : null,
      line: Number(located?.[2] ?? 1),
      column: Number(located?.[3] ?? 1),
      severity: severity === 'error' ? 'error' : 'warning',
      // Paths inside the folder are shown as in the explorer.
      message: message.replaceAll(`${root}/`, ''),
    }
    found.set(JSON.stringify(problem), problem)
  }
  const rank = (problem: XcodeProblem) => (problem.severity === 'error' ? 0 : 1)
  return [...found.values()].sort((a, b) => rank(a) - rank(b)).slice(0, MAX_PROBLEMS)
}
