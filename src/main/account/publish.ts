/**
 * Turns the state of the PlanetoIDE source folder into a release: one commit with the new version
 * and changelog, and its tag, sent to GitHub together. The commit is made in a separate index, so
 * the folder, its index and its branch stay as they were until GitHub has accepted it. Pure module
 * (no electron).
 */
import { randomUUID } from 'node:crypto'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { nextVersion, type ReleaseBump } from '@shared/account'
import { localize } from '../core/localize'
import { gitEnvironment, runGit } from '../git/exec'
import { shellEnvironment } from '../terminal/environment'

const NETWORK_TIMEOUT_MS = 5 * 60_000
const REMOTE_BRANCH = 'refs/remotes/origin/main'
/** Every published commit is public forever, and so is the address in it. */
const PRIVATE_ADDRESS = /@users\.noreply\.github\.com$/i

type Edit = (text: string) => string

/** Replaces exactly one match, or fails: a release with half of its version is worse than none. */
function replaceOnce(text: string, pattern: RegExp, replacement: (...parts: string[]) => string) {
  if (!pattern.test(text)) {
    throw new Error(localize('The version could not be written to the release files.'))
  }
  return text.replace(pattern, (...parts: string[]) => replacement(...parts))
}

export const withPackageVersion =
  (version: string): Edit =>
  (text) =>
    replaceOnce(text, /^( {2}"version": ")[^"]*"/m, (_, start) => `${start}${version}"`)

/** The lock file repeats the version in its first package, which is the project itself. */
export const withLockVersion =
  (version: string): Edit =>
  (text) =>
    replaceOnce(
      withPackageVersion(version)(text),
      /^( {4}"": \{[^}]*?^ {6}"version": ")[^"]*"/m,
      (_, start) => `${start}${version}"`,
    )

/** Gives the unreleased changes their version and leaves an empty section for the next ones. */
export const withReleasedChangelog =
  (version: string, date: string): Edit =>
  (text) => {
    const heading = /^## \[Unreleased\][^\r\n]*(\r?\n)/m
    const section = text.split(heading)[2]?.split(/^## /m)[0] ?? ''
    if (!/^\s*[-*] /m.test(section)) {
      throw new Error(
        localize('Describe the changes under [Unreleased] in both changelogs before publishing.'),
      )
    }
    return replaceOnce(
      text,
      heading,
      (_, eol) => `## [Unreleased]${eol}${eol}## [${version}] - ${date}${eol}`,
    )
  }

const localDate = (now: Date): string =>
  [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-')

const releaseEdits = (version: string, date: string): readonly (readonly [string, Edit])[] => [
  ['package.json', withPackageVersion(version)],
  ['package-lock.json', withLockVersion(version)],
  ['CHANGELOG.md', withReleasedChangelog(version, date)],
  ['CHANGELOG.pl.md', withReleasedChangelog(version, date)],
]

export interface ReleaseOptions {
  readonly git: string
  readonly root: string
  /** Address of the official repository; the remotes of the folder are not trusted for this. */
  readonly repository: string
  /** The account whose sign-in Git has to use. */
  readonly login: string
  /** For tests, which push to a folder. */
  readonly protocol?: string
}

export interface ReleasePlan {
  readonly version: string
  readonly head: string
  /** The files of the folder at the moment of the question. */
  readonly tree: string
  /** Changes that are not committed yet, as `git diff --name-status` prints them. */
  readonly changes: readonly string[]
  readonly unpublishedCommits: number
}

export function createReleaser({ git, root, repository, login, protocol }: ReleaseOptions) {
  const environment = (extra: NodeJS.ProcessEnv = {}) =>
    gitEnvironment(shellEnvironment(process.env), root, {
      GIT_ALLOW_PROTOCOL: protocol ?? 'https',
      ...extra,
    })

  const attempt = (
    args: readonly string[],
    options: { env?: NodeJS.ProcessEnv; input?: string; timeoutMs?: number } = {},
  ) => runGit(git, args, { cwd: root, env: environment(), ...options })

  const run = async (...[args, options]: Parameters<typeof attempt>): Promise<string> => {
    const { code, stdout, stderr } = await attempt(args, options)
    if (code !== 0) throw new Error(`Git: ${stderr.trim().slice(-600)}`)
    return stdout.toString('utf8')
  }
  const line = async (...parameters: Parameters<typeof run>) => (await run(...parameters)).trim()
  const network = { timeoutMs: NETWORK_TIMEOUT_MS }

  /** Runs with an index of its own that holds every file of the folder. */
  const withSnapshot = async <T>(
    use: (tree: string, env: NodeJS.ProcessEnv) => Promise<T>,
  ): Promise<T> => {
    const index = join(tmpdir(), `planeto-release-${randomUUID()}.index`)
    const env = environment({ GIT_INDEX_FILE: index })
    try {
      await run(['read-tree', 'HEAD'], { env })
      await run(['add', '--all'], { env })
      return await use(await line(['write-tree'], { env }), env)
    } finally {
      await rm(index, { force: true })
    }
  }

  const plan = async (bump: ReleaseBump): Promise<ReleasePlan> => {
    await run(['fetch', '--no-tags', repository, `+refs/heads/main:${REMOTE_BRANCH}`], network)
    const head = await line(['rev-parse', 'HEAD'])
    if ((await attempt(['merge-base', '--is-ancestor', REMOTE_BRANCH, head])).code !== 0) {
      throw new Error(
        localize('GitHub has commits that this folder does not have. Pull them before publishing.'),
      )
    }
    const range = `${REMOTE_BRANCH}..${head}`
    const addresses = (await run(['log', '--format=%ae%n%ce', range])).split('\n').filter(Boolean)
    const own = [
      await line(['var', 'GIT_AUTHOR_IDENT']),
      await line(['var', 'GIT_COMMITTER_IDENT']),
    ].map((identity) => /<([^>]*)>/.exec(identity)?.[1] ?? '')
    if (![...addresses, ...own].every((address) => PRIVATE_ADDRESS.test(address))) {
      throw new Error(
        localize(
          'The commits would publish a private e-mail address. Use your GitHub noreply address in Git.',
        ),
      )
    }

    const tree = await withSnapshot(async (snapshot) => snapshot)
    const { version: current } = JSON.parse(await run(['show', `${tree}:package.json`])) as {
      version?: unknown
    }
    const version = typeof current === 'string' ? nextVersion(current, bump) : null
    if (version === null) throw new Error(localize('The version in package.json is not valid.'))
    if ((await line(['ls-remote', repository, `refs/tags/v${version}`], network)) !== '') {
      throw new Error(localize('This version is already on GitHub.'))
    }
    // Problems with the release files have to show before the long checks, not after them.
    for (const [path, edit] of releaseEdits(version, localDate(new Date()))) {
      edit(await run(['show', `${tree}:${path}`]))
    }
    return {
      version,
      head,
      tree,
      changes: (await run(['diff-tree', '-r', '--name-status', head, tree]))
        .split('\n')
        .filter(Boolean),
      unpublishedCommits: Number(await line(['rev-list', '--count', range])),
    }
  }

  /** Brings the folder to the commit that GitHub already has. */
  const adopt = async (commit: string, plan: ReleasePlan, date: string): Promise<void> => {
    for (const [path, edit] of releaseEdits(plan.version, date)) {
      const file = join(root, path)
      await writeFile(file, edit(await readFile(file, 'utf8')))
    }
    await run(['update-ref', '-m', `release: ${plan.version}`, 'HEAD', commit, plan.head])
    await run(['reset', '--quiet'])
    await run(['update-ref', REMOTE_BRANCH, commit])
    await run(['tag', `v${plan.version}`, commit])
  }

  const publish = async (plan: ReleasePlan): Promise<{ readonly adopted: boolean }> => {
    const date = localDate(new Date())
    const commit = await withSnapshot(async (tree, env) => {
      if (tree !== plan.tree || (await line(['rev-parse', 'HEAD'])) !== plan.head) {
        throw new Error(localize('Files changed during the checks. Nothing was published.'))
      }
      for (const [path, edit] of releaseEdits(plan.version, date)) {
        const input = edit(await run(['show', `${tree}:${path}`]))
        const blob = await line(['hash-object', '-w', '--stdin'], { input })
        await run(['update-index', '--cacheinfo', `100644,${blob},${path}`], { env })
      }
      const released = await line(['write-tree'], { env })
      const message = `chore(release): PlanetoIDE ${plan.version}`
      return line(['commit-tree', released, '-p', plan.head, '-m', message])
    })
    await run(
      [
        '-c',
        `credential.https://github.com.username=${login}`,
        'push',
        '--atomic',
        '--no-follow-tags',
        repository,
        `${commit}:refs/heads/main`,
        `${commit}:refs/tags/v${plan.version}`,
      ],
      network,
    )
    try {
      await adopt(commit, plan, date)
      return { adopted: true }
    } catch {
      return { adopted: false }
    }
  }

  return { plan, publish }
}
