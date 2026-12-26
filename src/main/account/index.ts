/** The account domain: signing in with GitHub, rebuilding from source and the owner's releases. */
import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { shell } from 'electron'
import {
  ACCOUNT_EVENT,
  ACCOUNT_INVOKE,
  ACCOUNT_INVOKE_ALLOWLIST,
  RELEASE_BUMPS,
  type AccountEventMap,
  type AccountInvokeMap,
  type AccountJob,
  type AccountState,
  type ReleaseBump,
} from '@shared/account'
import { failure, success } from '../core/ipc-guard'
import { localize } from '../core/localize'
import { powershellPath, system32 } from '../core/system32'
import type { ToolContext, ToolDomain } from '../core/tool-domain'
import { findGit, GitFailure } from '../git/exec'
import { shellEnvironment } from '../terminal/environment'
import { REPOSITORY_URL } from '../updates'
import { fetchGitHubAvatar, isGitHubUser, signInToGitHub, type GitHubUser } from './github'
import { createReleaser } from './publish'

/** GitHub's number of the account that owns the repository. A login can be given up and reused. */
export const OWNER_ID = 53356090

const RUN_TIMEOUT_MS = 30 * 60_000
/** Long enough to read that the app is about to restart. */
const RESTART_DELAY_SECONDS = 5
const LISTED_CHANGES = 20

const execFileAsync = promisify(execFile)

const isEmpty = (args: readonly unknown[]): args is [] => args.length === 0

/** Runs a script of the opened source folder; fails with the end of what it printed. */
async function runScript(root: string, file: string, args: readonly string[]): Promise<void> {
  try {
    await execFileAsync(file, [...args], {
      cwd: root,
      env: shellEnvironment(process.env),
      timeout: RUN_TIMEOUT_MS,
      maxBuffer: 64 * 1024 * 1024,
      windowsHide: true,
    })
  } catch (error) {
    const { stderr, stdout, message } = error as Error & { stderr?: string; stdout?: string }
    const output = [stdout, stderr].map((text) => text?.trim()).filter(Boolean)
    throw new Error((output.join('\n') || message).slice(-1200), { cause: error })
  }
}

async function sourceVersion(root: string): Promise<string | null> {
  try {
    const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')) as {
      name?: unknown
      version?: unknown
    }
    return manifest.name === 'planetoide' && typeof manifest.version === 'string'
      ? manifest.version
      : null
  } catch {
    return null
  }
}

export function createAccountDomain(
  context: ToolContext<AccountEventMap>,
  userDataDir: string,
): ToolDomain<AccountInvokeMap> {
  /** Who signed in, without any secret: Git Credential Manager keeps the token. */
  const accountFile = join(userDataDir, 'account.json')
  let user: GitHubUser | null = null
  try {
    const saved: unknown = JSON.parse(readFileSync(accountFile, 'utf8'))
    if (isGitHubUser(saved)) user = saved
  } catch {
    // Nobody has signed in yet.
  }

  let root: string | null = null
  let signingIn: AbortController | null = null
  let avatarFetchedForId: number | null = null
  let state: Omit<AccountState, 'account' | 'owner'> = {
    project: null,
    job: null,
    restarting: false,
    published: null,
    error: null,
  }

  const shown = (): AccountState => ({
    ...state,
    account: user && { login: user.login, name: user.name, avatarUrl: user.avatarUrl ?? null },
    owner: user?.id === OWNER_ID,
  })
  const update = (patch: Partial<typeof state>): void => {
    state = { ...state, ...patch }
    context.emit(ACCOUNT_EVENT.state, shown())
  }
  const current = () => success(shown())

  const ensureAvatar = (): void => {
    const active = user
    if (active === null || active.avatarUrl || avatarFetchedForId === active.id) return
    avatarFetchedForId = active.id
    void fetchGitHubAvatar(active.id).then(async (avatarUrl) => {
      if (avatarUrl === null || user?.id !== active.id) return
      const next: GitHubUser = { ...user, avatarUrl }
      user = next
      await writeFile(accountFile, JSON.stringify(next)).catch(() => {})
      context.emit(ACCOUNT_EVENT.state, shown())
    })
  }

  const readProject = async (): Promise<void> => {
    const opened = root
    const version = opened === null ? null : await sourceVersion(opened)
    if (opened === root) update({ project: version === null ? null : { version } })
  }

  const remember = async (next: GitHubUser): Promise<void> => {
    user = next
    await writeFile(accountFile, JSON.stringify(next))
  }

  /** One job at a time; what goes wrong is shown next to the buttons. */
  const during = async (job: AccountJob, work: () => Promise<void>) => {
    if (state.job !== null) return failure('NOT_AVAILABLE', 'Wait until the current task ends.')
    update({ job, error: null, restarting: false })
    try {
      await work()
    } catch (error) {
      if (!(error instanceof GitFailure)) {
        update({ error: error instanceof Error ? error.message : String(error) })
      } else if (error.reason === 'timeout') {
        update({ error: localize('Git took too long and was stopped.') })
      } else if (error.reason !== 'aborted') {
        update({ error: localize('Git could not be started.') })
      }
    } finally {
      update({ job: null })
    }
    return current()
  }

  /** Asks GitHub, not the saved file, who is signed in. Returns the owner's login. */
  const requireOwner = async (): Promise<string> => {
    if (user === null) throw new Error(localize('Sign in with GitHub first.'))
    const fresh = await signInToGitHub({ directory: userDataDir, login: user.login })
    await remember(fresh)
    if (fresh.id !== OWNER_ID) {
      throw new Error(localize('Only the owner of PlanetoIDE can release an update.'))
    }
    return fresh.login
  }

  const requireSource = async (): Promise<string> => {
    const opened = root
    if (opened === null || (await sourceVersion(opened)) === null) {
      throw new Error(localize('Open the source folder of PlanetoIDE first.'))
    }
    return opened
  }

  const accepted = async (message: string, detail: string, button: string): Promise<boolean> => {
    const choice = await context.confirm({
      type: 'warning',
      title: 'PlanetoIDE',
      message,
      detail,
      buttons: [button, localize('Cancel')],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    })
    if (choice === null) throw new Error(localize('Another dialog is already open.'))
    return choice === 0
  }

  const rebuildAndUpdate = () =>
    during('rebuild', async () => {
      if (process.platform !== 'win32') {
        throw new Error(localize('Rebuilding and updating from the source works on Windows only.'))
      }
      const source = await requireSource()
      const detail = localize(
        'The build takes a few minutes. Then PlanetoIDE closes, installs the new version and starts again. Every terminal and AI agent running in it ends.',
      )
      if (
        !(await accepted(
          localize('Rebuild PlanetoIDE from this folder and update it?'),
          `${source}\n\n${detail}`,
          localize('Rebuild and update'),
        ))
      ) {
        return
      }
      await runScript(source, powershellPath(), [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        join(source, 'scripts', 'update-local.ps1'),
        '-DelaySeconds',
        String(RESTART_DELAY_SECONDS),
      ])
      update({ restarting: true })
    })

  const publish = (bump: ReleaseBump) =>
    during('publish', async () => {
      const source = await requireSource()
      const login = await requireOwner()
      const git = await findGit(process.env, source)
      if (git === null) throw new Error(localize('Git could not be started.'))
      const releaser = createReleaser({ git, root: source, login, repository: REPOSITORY_URL })
      const plan = await releaser.plan(bump)

      const hidden = plan.changes.length - LISTED_CHANGES
      const detail = [
        localize(
          'Everything listed here becomes public. After the checks pass, it goes to GitHub, which builds the installer and offers the update to every user.',
        ),
        '',
        localize(`Commits not published yet: ${plan.unpublishedCommits}`),
        localize(`Changed files: ${plan.changes.length}`),
        ...plan.changes.slice(0, LISTED_CHANGES).map((change) => change.replace('\t', '  ')),
        ...(hidden > 0 ? [localize(`and ${hidden} more`)] : []),
      ].join('\n')
      const message = localize(`Publish PlanetoIDE ${plan.version}?`)
      if (!(await accepted(message, detail, localize('Publish')))) return

      update({ job: 'checks' })
      const checks = 'npm run typecheck && npm run lint && npm test'
      if (process.platform === 'win32') {
        await runScript(source, system32('cmd.exe'), ['/d', '/s', '/c', checks])
      } else {
        await runScript(source, '/bin/sh', ['-c', checks])
      }
      update({ job: 'publish' })
      const { adopted } = await releaser.publish(plan)
      update({
        published: plan.version,
        error: adopted
          ? null
          : localize('The update is published, but the Git state of this folder was not updated.'),
      })
      await readProject()
    })

  return {
    allowlist: ACCOUNT_INVOKE_ALLOWLIST,
    onWorkspaceOpened: (workspace) => {
      root = workspace.root
      void readProject()
    },
    onWorkspaceClosed: () => {
      root = null
      void readProject()
    },
    validators: {
      [ACCOUNT_INVOKE.getState]: isEmpty,
      [ACCOUNT_INVOKE.signIn]: isEmpty,
      [ACCOUNT_INVOKE.cancelSignIn]: isEmpty,
      [ACCOUNT_INVOKE.signOut]: isEmpty,
      [ACCOUNT_INVOKE.rebuildAndUpdate]: isEmpty,
      [ACCOUNT_INVOKE.publish]: (args): args is [ReleaseBump] =>
        args.length === 1 && RELEASE_BUMPS.some((bump) => bump === args[0]),
      [ACCOUNT_INVOKE.openReleaseProgress]: isEmpty,
    },
    handlers: {
      [ACCOUNT_INVOKE.getState]: async () => {
        await readProject()
        ensureAvatar()
        return current()
      },
      [ACCOUNT_INVOKE.signIn]: () =>
        during('sign-in', async () => {
          const controller = new AbortController()
          signingIn = controller
          try {
            await remember(
              await signInToGitHub({ directory: userDataDir, signal: controller.signal }),
            )
          } catch (error) {
            // Cancelled by the user: not a problem to report.
            if (!controller.signal.aborted) throw error
          } finally {
            signingIn = null
          }
        }),
      [ACCOUNT_INVOKE.cancelSignIn]: () => {
        signingIn?.abort()
        return current()
      },
      [ACCOUNT_INVOKE.signOut]: async () => {
        if (state.job !== null) return failure('NOT_AVAILABLE', 'Wait until the current task ends.')
        // Git keeps its own sign-in: terminals and other programs use it too.
        await rm(accountFile, { force: true })
        user = null
        avatarFetchedForId = null
        update({ error: null, published: null })
        return current()
      },
      [ACCOUNT_INVOKE.rebuildAndUpdate]: rebuildAndUpdate,
      [ACCOUNT_INVOKE.publish]: publish,
      [ACCOUNT_INVOKE.openReleaseProgress]: async () => {
        await shell.openExternal(`${REPOSITORY_URL}/actions/workflows/release.yml`)
        return success()
      },
    },
  }
}
