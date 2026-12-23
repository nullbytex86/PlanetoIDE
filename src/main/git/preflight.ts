/**
 * Decides, before any command that opens the repository, whether its own configuration could start
 * programs or move the work tree. Pure module (no electron). See docs/PHASE4.md section 7.
 */
import { createHash } from 'node:crypto'
import { lstat, mkdir, readdir, readFile, realpath, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { GitUnavailableReason } from '@shared/git'
import { errorCode } from '../workspace/fs-errors'
import { isSamePath } from '../workspace/path-guard'
import {
  findGit,
  gitEnvironment,
  globalFlags,
  isSupportedVersion,
  runGit,
  type GitOutput,
  type GitRunOptions,
} from './exec'

const CONFIG_BYTES = 1024 * 1024
const REPORTED_SETTINGS = 50
const SETTING_CHARS = 120

const CORE_KEYS = [
  'repositoryformatversion',
  'filemode',
  'bare',
  'logallrefupdates',
  'symlinks',
  'ignorecase',
  'autocrlf',
  'eol',
  'safecrlf',
  'precomposeunicode',
  'longpaths',
  'quotepath',
  // Always overridden on the command line.
  'fsmonitor',
  'hookspath',
  'untrackedcache',
]

const PLAIN_KEYS = new Set([
  ...CORE_KEYS.map((key) => `core.${key}`),
  'commit.gpgsign',
  'extensions.objectformat',
  'init.defaultbranch',
  'user.name',
  'user.email',
  'submodule.active',
  'push.default',
  'push.autosetupremote',
  'pull.rebase',
  'pull.ff',
  'fetch.prune',
])

const SUBSECTION_KEYS: Readonly<Record<string, readonly string[]>> = {
  branch: ['remote', 'merge', 'rebase', 'description'],
  remote: ['url', 'pushurl', 'fetch', 'tagopt', 'prune'],
  submodule: ['url', 'active'],
}

/** `key` as `git config --list` prints it: section and variable in lower case. */
export function isAllowedKey(key: string): boolean {
  if (PLAIN_KEYS.has(key)) return true
  const first = key.indexOf('.')
  const last = key.lastIndexOf('.')
  if (first < 0 || first === last) return false
  return SUBSECTION_KEYS[key.slice(0, first)]?.includes(key.slice(last + 1)) ?? false
}

/** Settings whose value is a command or a program. */
const PROGRAM_KEY =
  /^(filter\..*\.(clean|smudge|process)|diff\.(external|.*\.(textconv|command))|merge\..*\.driver|hook\..*|alias\..*|pager\..*|core\.(sshcommand|pager|editor|askpass|gitproxy|alternaterefscommand)|gpg\.(.*\.)?(program|defaultkeycommand)|credential\.(.*\.)?helper|sequence\.editor|interactive\.difffilter|(difftool|mergetool)\..*\.(cmd|path)|remote\..*\.(uploadpack|receivepack|proxy|vcs)|uploadpack\.packobjectshook|trailer\..*\.(cmd|command))$/s

const ALTERNATES = 'objects/info/alternates'

/** Lower comes first, so that what matters most is never cut off. */
const rank = (key: string): number => (PROGRAM_KEY.test(key) ? 0 : key === ALTERNATES ? 1 : 2)

/** Setting names for the UI. A subsection can be a URL with a credential in it, so it is hidden. */
function settingNames(keys: readonly string[]): string[] {
  const names = keys.map((key) => {
    const first = key.indexOf('.')
    const last = key.lastIndexOf('.')
    let name = key
    if (first !== last) {
      const subsection = key.slice(first + 1, last)
      if (/:\/\/|@|[\\/]/.test(subsection)) name = `${key.slice(0, first)}.*${key.slice(last)}`
    }
    return name.replace(/\p{C}/gu, '?').slice(0, SETTING_CHARS)
  })
  return [...new Set(names)]
}

export function describeSettings(keys: readonly string[]): string[] {
  return settingNames(keys).slice(0, REPORTED_SETTINGS)
}

export interface Repository {
  readonly root: string
  /** A command in the repository, with the hardening flags. */
  run(
    args: readonly string[],
    options?: Pick<GitRunOptions, 'input' | 'maxBytes' | 'signal'>,
  ): Promise<GitOutput>
}

export type Preflight =
  | {
      readonly kind: 'unavailable'
      readonly reason: GitUnavailableReason
      readonly message: string
    }
  | {
      readonly kind: 'untrusted'
      readonly settings: readonly string[]
      /** How many more names there are than `settings` holds. */
      readonly omitted: number
      /** Identifies the configuration the user is asked to trust. */
      readonly fingerprint: string
    }
  | { readonly kind: 'ready'; readonly repository: Repository }

export interface PreflightOptions {
  readonly root: string
  /** Owned by the IDE; kept empty. Hooks path and working directory for reading the config. */
  readonly emptyDirectory: string
  /** The fingerprint the user has trusted, if any. */
  readonly trusted: string | null
  readonly env?: NodeJS.ProcessEnv
  /** Added after the hardening variables; for tests. */
  readonly extraEnv?: NodeJS.ProcessEnv
  readonly signal?: AbortSignal
}

const unavailable = (reason: GitUnavailableReason, message: string): Preflight => ({
  kind: 'unavailable',
  reason,
  message,
})

const gitMissing = () =>
  unavailable(
    'git-missing',
    'Git 2.38 or newer was not found. Install Git for Windows, then refresh.',
  )
const noRepository = () =>
  unavailable(
    'no-repository',
    'This folder is not a Git repository. Run "git init" in a terminal to create one.',
  )
export const unsupportedMessage =
  'This repository is not supported: linked worktrees, submodules, bare repositories, redirected work trees, included configuration files and unreadable configurations have to be used from a terminal.'
const unsupported = () => unavailable('unsupported', unsupportedMessage)

async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path)
    return true
  } catch (error) {
    if (errorCode(error) === 'ENOENT' || errorCode(error) === 'ENOTDIR') return false
    throw error
  }
}

/** `null` when `<root>/.git` is a real directory of this folder. Parents are never searched. */
async function checkGitDirectory(root: string): Promise<Preflight | null> {
  const directory = join(root, '.git')
  try {
    const stats = await lstat(directory)
    if (!stats.isDirectory() || !isSamePath(await realpath(directory), directory)) {
      return unsupported()
    }
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return noRepository()
    return unsupported()
  }
  return (await exists(join(directory, 'commondir'))) ? unsupported() : null
}

async function readConfig(path: string): Promise<Buffer | null> {
  try {
    const stats = await lstat(path)
    if (!stats.isFile() || stats.size > CONFIG_BYTES) return null
    const bytes = await readFile(path)
    return bytes.length > CONFIG_BYTES ? null : bytes
  } catch {
    return null
  }
}

async function ensureEmpty(directory: string): Promise<void> {
  await mkdir(directory, { recursive: true })
  if ((await readdir(directory)).length === 0) return
  await rm(directory, { recursive: true, force: true })
  await mkdir(directory, { recursive: true })
}

/** Versions already checked, per executable. */
const versions = new Map<string, boolean>()

export async function preflight(options: PreflightOptions): Promise<Preflight> {
  const { root, emptyDirectory, signal } = options
  const inherited = options.env ?? process.env

  const directoryProblem = await checkGitDirectory(root)
  if (directoryProblem) return directoryProblem

  const git = await findGit(inherited, root)
  if (git === null) return gitMissing()
  await ensureEmpty(emptyDirectory)

  const flags = globalFlags(emptyDirectory)
  const away = {
    cwd: emptyDirectory,
    env: gitEnvironment(inherited, emptyDirectory, options.extraEnv),
    signal,
  }
  if (!versions.has(git)) {
    const output = await runGit(git, ['--version'], away)
    if (output.code !== 0) return gitMissing()
    versions.set(git, isSupportedVersion(output.stdout.toString('utf8')))
  }
  if (!versions.get(git)) return gitMissing()

  // Reads this one file: it neither opens the repository nor follows `include`.
  const readOnly = (path: string) => ['config', '--file', path, '--no-includes']
  // `null`: unreadable, changed while it was read, or it pulls in files that are not checked.
  const readKeys = async (path: string): Promise<{ bytes: Buffer; keys: string[] } | null> => {
    const bytes = await readConfig(path)
    if (bytes === null) return null
    const list = [...flags, ...readOnly(path), '--list', '--name-only', '-z']
    const listing = await runGit(git, list, away)
    if (listing.code !== 0) return null
    const keys = listing.stdout.toString('utf8').split('\0').filter(Boolean)
    if (keys.some((key) => /^include(if)?\./.test(key))) return null
    // What was listed must be what gets hashed.
    const again = await readConfig(path)
    return again?.equals(bytes) ? { bytes, keys } : null
  }

  const configPath = join(root, '.git', 'config')
  const config = await readKeys(configPath)
  if (config === null) return unsupported()
  const { keys } = config

  if (keys.includes('core.worktree')) return unsupported()
  if (keys.includes('core.bare')) {
    const bare = await runGit(
      git,
      [...flags, ...readOnly(configPath), '--type=bool', '--get', 'core.bare'],
      away,
    )
    if (bare.code !== 0 || bare.stdout.toString('utf8').trim() !== 'false') return unsupported()
  }
  const risky = keys.filter((key) => !isAllowedKey(key))

  // Git reads this file only with the extension, which is never on the allowlist.
  let worktreeBytes: Buffer | null = null
  const worktreePath = join(root, '.git', 'config.worktree')
  if (keys.includes('extensions.worktreeconfig') && (await exists(worktreePath))) {
    const worktree = await readKeys(worktreePath)
    if (worktree === null) return unsupported()
    worktreeBytes = worktree.bytes
    risky.push(...worktree.keys.filter((key) => !isAllowedKey(key)))
  }

  let alternates: Buffer | null = null
  const alternatesPath = join(root, '.git', 'objects', 'info', 'alternates')
  if (await exists(alternatesPath)) {
    alternates = await readConfig(alternatesPath)
    if (alternates === null) return unsupported()
    risky.push(ALTERNATES)
  }

  const env = gitEnvironment(inherited, root, options.extraEnv)
  const repository: Repository = {
    root,
    run: (args, runOptions) => runGit(git, [...flags, ...args], { ...runOptions, cwd: root, env }),
  }

  if (risky.length > 0) {
    const hash = createHash('sha256')
    // Length prefixed: content cannot move from one file into another unnoticed.
    for (const part of [config.bytes, worktreeBytes, alternates]) {
      hash.update(`${part?.length ?? -1}\0`).update(part ?? '')
    }
    const fingerprint = hash.digest('hex')
    if (options.trusted !== fingerprint) {
      const names = settingNames([...risky].sort((a, b) => rank(a) - rank(b)))
      const settings = names.slice(0, REPORTED_SETTINGS)
      const omitted = names.length - settings.length
      return { kind: 'untrusted', settings, omitted, fingerprint }
    }
    // A trusted setting can still move the work tree, which is refused all the same.
    const top = await repository.run(['rev-parse', '--show-toplevel'], { signal })
    if (top.code !== 0) return unsupported()
    const real = await realpath(top.stdout.toString('utf8').trim()).catch(() => null)
    if (real === null || !isSamePath(real, root)) return unsupported()
  }

  return { kind: 'ready', repository }
}
