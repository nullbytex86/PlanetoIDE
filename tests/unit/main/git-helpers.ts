/**
 * Real Git in throwaway folders. The user's and the machine's configuration are never read or
 * written: `HOME` and the global config point into the temporary folder.
 */
import { execFileSync } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { GitEventMap, GitRepositoryState } from '../../../src/shared/git'
import { success } from '../../../src/main/core/ipc-guard'
import { createSerialQueue } from '../../../src/main/core/serial-queue'
import type { ToolContext, ToolWorkspace } from '../../../src/main/core/tool-domain'
import { createGitDomain } from '../../../src/main/git'
import { temporaryDirectory } from './temp-directory'

export interface Fixture {
  readonly base: string
  readonly root: string
  readonly workspace: ToolWorkspace
  readonly domain: ReturnType<typeof createGitDomain>
  readonly events: unknown[]
  readonly dialogs: { message: string; detail: string }[]
  readonly trashed: string[]
  /** The index of the button the next dialogs answer with; 0 confirms, 1 cancels. */
  answer: number
  /** Runs while a dialog is open. */
  onDialog: () => Promise<void>
  git(...args: string[]): string
  write(path: string, content: string | Buffer, directory?: string): Promise<void>
  state(): Promise<GitRepositoryState>
  close(): void
}

const open: Fixture[] = []

export function closeFixtures(): void {
  for (const fixture of open.splice(0)) fixture.close()
}

export async function createFixture(
  options: { init?: boolean; identity?: boolean } = {},
): Promise<Fixture> {
  const base = await temporaryDirectory()
  const root = join(base, 'project')
  const home = join(base, 'home')
  const userData = join(base, 'user-data')
  await Promise.all([root, home, userData].map((path) => mkdir(path, { recursive: true })))

  const globalConfig = join(home, '.gitconfig')
  await writeFile(
    globalConfig,
    options.identity === false
      ? ''
      : '[user]\n\tname = Test Person\n\temail = test@example.com\n[core]\n\tautocrlf = false\n',
  )
  const isolation = {
    HOME: home,
    USERPROFILE: home,
    XDG_CONFIG_HOME: home,
    GIT_CONFIG_GLOBAL: globalConfig,
    GIT_CONFIG_NOSYSTEM: '1',
  }
  const setupEnv = { ...process.env, ...isolation }

  const git = (...args: string[]): string =>
    execFileSync('git', args, {
      cwd: root,
      env: setupEnv,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
  if (options.init !== false) git('init', '-q', '-b', 'main')

  const workspace: ToolWorkspace = {
    id: 'workspace-1',
    root,
    guard: { root, protectedDirectory: userData },
    mutate: createSerialQueue(),
  }
  const events: unknown[] = []
  const dialogs: Fixture['dialogs'] = []
  const trashed: string[] = []
  let isOpen = true

  const context: ToolContext<GitEventMap> = {
    getWorkspace: (id) => (isOpen && id === workspace.id ? workspace : null),
    emit: (channel, payload) => events.push({ channel, payload }),
    confirm: async ({ message, detail }) => {
      dialogs.push({ message, detail: detail ?? '' })
      await fixture.onDialog()
      return fixture.answer
    },
    trash: async (_workspace, path) => {
      trashed.push(path)
      await rm(join(root, path))
      return success()
    },
  }
  const domain = createGitDomain(context, { extraEnv: isolation, refreshDelayMs: 20 })

  const fixture: Fixture = {
    base,
    root,
    workspace,
    domain,
    events,
    dialogs,
    trashed,
    answer: 0,
    onDialog: async () => undefined,
    git,
    write: async (path, content, directory = root) => {
      const file = join(directory, path)
      await mkdir(dirname(file), { recursive: true })
      await writeFile(file, content)
    },
    state: async () => {
      const result = await domain.handlers['git:get-state'](workspace.id)
      if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`)
      return result.value
    },
    close: () => {
      isOpen = false
      domain.onWorkspaceClosed(workspace.id)
    },
  }
  open.push(fixture)
  return fixture
}

export async function ready(fixture: Fixture) {
  const state = await fixture.state()
  if (state.state !== 'ready') throw new Error(`state is ${JSON.stringify(state)}`)
  return state
}

/** Every file once, with a commit. */
export async function committed(files: Record<string, string>): Promise<Fixture> {
  const fixture = await createFixture()
  for (const [path, content] of Object.entries(files)) await fixture.write(path, content)
  fixture.git('add', '-A')
  fixture.git('commit', '-q', '-m', 'Initial')
  return fixture
}
