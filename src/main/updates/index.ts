import { execFile } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { app, shell } from 'electron'
import {
  UPDATES_EVENT,
  UPDATES_INVOKE,
  UPDATES_INVOKE_ALLOWLIST,
  type UpdateNotification,
  type UpdateState,
  type UpdatesEventMap,
  type UpdatesInvokeMap,
} from '@shared/updates'
import { failure, success } from '../core/ipc-guard'
import type { ToolContext, ToolDomain } from '../core/tool-domain'
import { applyStagedBuild, backupPath, stageBuild } from './staged-build'

const execFileAsync = promisify(execFile)
const DEFAULT_REPO = 'nullbytex86/PlanetoIDE'
const REPO_SLUG_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
const BUILD_TIMEOUT_MS = 5 * 60_000

const isEmpty = (args: readonly unknown[]): args is [] => args.length === 0
const isRepoArg = (args: readonly unknown[]): args is [string] =>
  args.length === 1 &&
  typeof args[0] === 'string' &&
  (args[0].trim() === '' || REPO_SLUG_RE.test(args[0].trim()))
const isReleaseUrlArg = (args: readonly unknown[]): args is [string] =>
  args.length === 1 && typeof args[0] === 'string' && args[0].startsWith('https://github.com/')

function parseSemver(raw: string): [number, number, number] {
  const cleaned = raw.trim().replace(/^v/i, '').split('-')[0] ?? '0.0.0'
  const parts = cleaned.split('.').map((n) => Number.parseInt(n, 10) || 0)
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0]
}

function isNewerVersion(candidate: string, current: string): boolean {
  const a = parseSemver(candidate)
  const b = parseSemver(current)
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0)
  }
  return false
}

function parseReleaseNotes(body: string | null | undefined): readonly string[] {
  if (!body) return []
  return body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'))
    .map((line) => line.replace(/^[-*•]\s*/, ''))
    .slice(0, 8)
}

/** Runs the repository's own build script. Nothing here comes from the renderer. */
async function runBuild(root: string): Promise<void> {
  const env: Record<string, string | undefined> = { ...process.env }
  delete env['ELECTRON_RUN_AS_NODE']
  // Node refuses to spawn `npm.cmd` directly (EINVAL), so Windows goes through cmd.exe.
  const [file, args]: [string, string[]] =
    process.platform === 'win32'
      ? [process.env['ComSpec'] ?? 'cmd.exe', ['/d', '/s', '/c', 'npm run build']]
      : ['npm', ['run', 'build']]
  try {
    await execFileAsync(file, args, {
      cwd: root,
      env,
      timeout: BUILD_TIMEOUT_MS,
      maxBuffer: 16 * 1024 * 1024,
      windowsHide: true,
    })
  } catch (error) {
    const { stderr, stdout, message } = error as Error & { stderr?: string; stdout?: string }
    const output = (stderr?.trim() || stdout?.trim() || message).slice(-600)
    throw new Error(`Budowanie nie powiodło się, IDE pozostaje bez zmian.\n${output}`, {
      cause: error,
    })
  }
}

async function isPlanetoSourceFolder(root: string): Promise<boolean> {
  try {
    const raw = await readFile(join(root, 'package.json'), 'utf8')
    const pkg = JSON.parse(raw) as { name?: string }
    return pkg.name === 'planetoide'
  } catch {
    return false
  }
}

async function readRecentGitCommits(root: string): Promise<readonly string[]> {
  try {
    const { stdout } = await execFileAsync('git', ['log', '-n', '5', '--pretty=format:%s'], {
      cwd: root,
      timeout: 4000,
      windowsHide: true,
    })
    return stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
  } catch {
    return []
  }
}

interface PersistedUpdateConfig {
  readonly githubRepo?: string
}

export interface UpdatesPorts {
  /** Quits through the normal window closing, so that unsaved files are asked about. */
  requestRestart(): void
}

export interface UpdatesDomain extends ToolDomain<UpdatesInvokeMap> {
  /** For the `quit` event: swaps in a prepared build, if there is one. Throws when it cannot. */
  applyPendingUpdate(): void
}

export function createUpdatesDomain(
  context: ToolContext<UpdatesEventMap>,
  userDataDir: string,
  ports: UpdatesPorts,
): UpdatesDomain {
  const configPath = join(userDataDir, 'updates-config.json')
  const currentVersion = app.getVersion() || '0.1.0'
  const targetOut = join(resolve(app.getAppPath()), 'out')
  // The portable launcher deletes its unpacked files on exit, so nothing written there survives.
  const selfUpdateSupported = !process.env['PORTABLE_EXECUTABLE_FILE']
  let selfRepoRoot: string | null = null
  let staged = false

  let state: UpdateState = {
    currentVersion,
    isSelfProject: false,
    selfUpdateSupported,
    githubRepo: DEFAULT_REPO,
    checking: false,
    rebuilding: false,
    pendingRestart: false,
    lastCheckedAt: null,
    error: null,
    notifications: [
      {
        id: `welcome-${currentVersion}`,
        kind: 'info',
        title: `PlanetoIDE v${currentVersion}`,
        version: currentVersion,
        summary:
          'IDE jest gotowe do pracy. Tutaj pojawią się informacje o aktualizacjach i zmianach.',
        changelog: [
          'Osadzone okna AI CLI (Claude Code, Codex, Gemini, Ollama, OpenCode)',
          'Odtwarzacz Spotify z prawdziwą okładką, głośnością i zsynchronizowanym tekstem',
          'Nowy Eksplorator z zakładkami, filtrami i kartą Outline',
        ],
        createdAt: new Date().toISOString(),
        read: true,
        requiresRestart: false,
      },
    ],
  }

  const emit = () => context.emit(UPDATES_EVENT.state, state)
  const update = (patch: Partial<UpdateState>) => {
    state = { ...state, ...patch }
    emit()
  }

  const pushNotification = (item: UpdateNotification) => {
    const withoutDup = state.notifications.filter((n) => n.id !== item.id)
    update({
      notifications: [item, ...withoutDup].slice(0, 20),
      pendingRestart: state.pendingRestart || item.requiresRestart,
    })
  }

  // Load the saved GitHub repo slug.
  void (async () => {
    try {
      const raw = await readFile(configPath, 'utf8')
      const parsed = JSON.parse(raw) as PersistedUpdateConfig
      // A saved empty value means the check was switched off.
      const saved = parsed.githubRepo
      if (typeof saved === 'string' && (saved === '' || REPO_SLUG_RE.test(saved))) {
        update({ githubRepo: saved })
      }
    } catch {
      // No saved config yet.
    }
  })()

  const prepareLocalUpdate = async (root: string): Promise<void> => {
    const sourceOut = join(root, 'out')
    // A build prepared earlier is gone as soon as a new one starts.
    staged = false
    update({ pendingRestart: false })
    await runBuild(root)
    // Run from source, the build has already written into the app's own folder.
    if (resolve(sourceOut) !== targetOut) {
      await stageBuild(sourceOut, targetOut)
      staged = true
    }
    const commits = await readRecentGitCommits(root)
    pushNotification({
      id: 'local-build',
      kind: 'local-update',
      title: 'Aktualizacja gotowa',
      version: `v${currentVersion} (lokalna)`,
      summary: 'Nowa kompilacja zostanie zastosowana po ponownym uruchomieniu IDE.',
      changelog:
        commits.length > 0
          ? commits
          : ['Zbudowano najnowszą wersję kodu z otwartego repozytorium PlanetoIDE.'],
      createdAt: new Date().toISOString(),
      read: false,
      requiresRestart: true,
    })
  }

  const checkGitHubRelease = async (): Promise<void> => {
    const repo = state.githubRepo.trim()
    if (!repo) return
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `PlanetoIDE/${currentVersion}`,
      },
      signal: AbortSignal.timeout(7000),
    })
    if (res.status === 404) return
    if (!res.ok) throw new Error(`GitHub API HTTP ${res.status}`)
    const data = (await res.json()) as {
      tag_name?: string
      name?: string
      body?: string
      html_url?: string
      published_at?: string
    }
    const tag = data.tag_name ?? ''
    if (!tag || !isNewerVersion(tag, currentVersion)) return
    const notes = parseReleaseNotes(data.body)
    pushNotification({
      id: `gh-release-${tag}`,
      kind: 'github-release',
      title: data.name?.trim() || `Nowa aktualizacja ${tag}`,
      version: tag,
      summary: `Dostępna jest nowa wersja PlanetoIDE (${tag}).`,
      changelog: notes.length > 0 ? notes : ['Nowe ulepszenia i poprawki stabilności.'],
      createdAt: data.published_at ?? new Date().toISOString(),
      read: false,
      requiresRestart: false,
      ...(data.html_url ? { releaseUrl: data.html_url } : {}),
    })
  }

  return {
    allowlist: UPDATES_INVOKE_ALLOWLIST,
    applyPendingUpdate: () => {
      if (!staged) return
      staged = false
      try {
        applyStagedBuild(targetOut)
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error)
        throw new Error(
          `Nie udało się podmienić plików IDE: ${reason}\nPoprzednia wersja: ${targetOut} lub ${backupPath(targetOut)}`,
          { cause: error },
        )
      }
    },
    onWorkspaceOpened: (workspace) => {
      void isPlanetoSourceFolder(workspace.root).then((isSelf) => {
        selfRepoRoot = isSelf ? workspace.root : null
        update({ isSelfProject: isSelf })
      })
    },
    onWorkspaceClosed: () => {
      selfRepoRoot = null
      update({ isSelfProject: false })
    },
    validators: {
      [UPDATES_INVOKE.getState]: isEmpty,
      [UPDATES_INVOKE.check]: isEmpty,
      [UPDATES_INVOKE.rebuildLocal]: isEmpty,
      [UPDATES_INVOKE.relaunch]: isEmpty,
      [UPDATES_INVOKE.setRepo]: isRepoArg,
      [UPDATES_INVOKE.markAllRead]: isEmpty,
      [UPDATES_INVOKE.openRelease]: isReleaseUrlArg,
    },
    handlers: {
      [UPDATES_INVOKE.getState]: () => success(state),

      [UPDATES_INVOKE.check]: async () => {
        if (state.checking) return success(state)
        update({ checking: true, error: null })
        try {
          await checkGitHubRelease()
          update({ checking: false, lastCheckedAt: new Date().toISOString(), error: null })
          return success(state)
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Nie udało się sprawdzić aktualizacji.'
          update({ checking: false, lastCheckedAt: new Date().toISOString(), error: msg })
          return success(state)
        }
      },

      [UPDATES_INVOKE.rebuildLocal]: async () => {
        if (!selfUpdateSupported) {
          return failure(
            'NOT_AVAILABLE',
            'Wersja portable nie może aktualizować samej siebie. Użyj wersji rozpakowanej.',
          )
        }
        if (!selfRepoRoot) {
          return failure(
            'NOT_AVAILABLE',
            'Otwórz folder z kodem źródłowym PlanetoIDE, aby zbudować i zastosować zmiany.',
          )
        }
        if (state.rebuilding) return success(state)
        const root = selfRepoRoot
        update({ rebuilding: true, error: null })
        try {
          const choice = await context.confirm({
            type: 'warning',
            title: 'Aktualizacja PlanetoIDE',
            message: 'Zbudować ten folder i zastąpić nim uruchomione IDE?',
            detail: `${root}\n\nZostanie uruchomione „npm run build” z tego folderu, a zbudowany kod będzie działał z pełnymi uprawnieniami IDE. Potwierdź tylko dla własnego, zaufanego kodu.`,
            buttons: ['Zbuduj i zaktualizuj', 'Anuluj'],
            defaultId: 1,
            cancelId: 1,
            noLink: true,
          })
          if (choice === 0) await prepareLocalUpdate(root)
          update({ rebuilding: false })
          return success(state)
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Budowanie nie powiodło się.'
          update({ rebuilding: false, error: msg })
          return failure('IO_ERROR', msg)
        }
      },

      [UPDATES_INVOKE.relaunch]: () => {
        if (state.rebuilding) return failure('NOT_AVAILABLE', 'Trwa budowanie.')
        ports.requestRestart()
        return success()
      },

      [UPDATES_INVOKE.setRepo]: async (repo) => {
        const clean = repo.trim()
        await mkdir(userDataDir, { recursive: true })
        await writeFile(configPath, JSON.stringify({ githubRepo: clean }, null, 2), 'utf8')
        update({ githubRepo: clean, error: null })
        return success(state)
      },

      [UPDATES_INVOKE.markAllRead]: () => {
        update({ notifications: state.notifications.map((n) => ({ ...n, read: true })) })
        return success(state)
      },

      [UPDATES_INVOKE.openRelease]: async (url) => {
        await shell.openExternal(url)
        return success()
      },
    },
  }
}
