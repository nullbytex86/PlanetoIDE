import { execFile, execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, rmSync } from 'node:fs'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { AiCliInfo, AiCliSession, AiCliStartMode, AiProviderId } from '@shared/ai'
import { powershellPath, system32 } from '../core/system32'
import { shellEnvironment } from '../terminal/environment'
import { loadSpawnPty } from '../terminal/pty'
import type { PtyProcess } from '../terminal/sessions'
import { antigravityPath } from './antigravity'

const execFileAsync = promisify(execFile)

interface CliDefinition {
  readonly providerId: AiProviderId
  readonly command: string
  readonly label: string
  readonly launchWin: string
  readonly launchPosix: string
  readonly installCommand: string
  /** Where the installer puts the program, for when PATH does not have it yet. */
  readonly installedPath?: () => string
}

const CLI_DEFINITIONS: readonly CliDefinition[] = [
  {
    providerId: 'anthropic',
    command: 'claude',
    label: 'Claude Code',
    launchWin: 'claude',
    launchPosix: 'claude',
    installCommand: 'npm install -g @anthropic-ai/claude-code',
  },
  {
    providerId: 'openai',
    command: 'codex',
    label: 'OpenAI Codex',
    launchWin: 'codex',
    launchPosix: 'codex',
    installCommand: 'npm install -g @openai/codex',
  },
  {
    providerId: 'gemini',
    // Google replaced Gemini CLI with Antigravity CLI: the old one no longer serves personal accounts.
    command: 'agy',
    label: 'Antigravity CLI (Gemini)',
    // The installer changes the user's PATH, which the running IDE does not see until it restarts.
    launchWin: '$env:Path += ";$env:LOCALAPPDATA\\agy\\bin"; agy',
    launchPosix: 'PATH="$PATH:$HOME/.local/bin" agy',
    installCommand:
      process.platform === 'win32'
        ? 'irm https://antigravity.google/cli/install.ps1 | iex'
        : 'curl -fsSL https://antigravity.google/cli/install.sh | bash',
    installedPath: antigravityPath,
  },
  {
    providerId: 'ollama',
    command: 'ollama',
    label: 'Ollama CLI',
    launchWin:
      'ollama list; Write-Host ""; Write-Host "Wpisz: ollama run <model> (np. ollama run qwen2.5-coder)" -ForegroundColor Cyan',
    launchPosix: 'ollama list; echo ""; echo "Run a model: ollama run <model>"',
    installCommand: 'winget install Ollama.Ollama',
  },
  {
    providerId: 'deepseek',
    command: 'opencode',
    label: 'OpenCode (DeepSeek)',
    launchWin: 'opencode',
    launchPosix: 'opencode',
    installCommand: 'npm install -g opencode-ai',
  },
  {
    providerId: 'mistral',
    command: 'opencode',
    label: 'OpenCode (Mistral)',
    launchWin: 'opencode',
    launchPosix: 'opencode',
    installCommand: 'npm install -g opencode-ai',
  },
  {
    providerId: 'openrouter',
    command: 'opencode',
    label: 'OpenCode (OpenRouter)',
    launchWin: 'opencode',
    launchPosix: 'opencode',
    installCommand: 'npm install -g opencode-ai',
  },
  {
    providerId: 'xai',
    command: 'opencode',
    label: 'OpenCode (Grok)',
    launchWin: 'opencode',
    launchPosix: 'opencode',
    installCommand: 'npm install -g opencode-ai',
  },
]

const CLI_BY_PROVIDER = new Map(CLI_DEFINITIONS.map((d) => [d.providerId, d]))

async function resolveCommandPath(command: string): Promise<string | null> {
  const isWin = process.platform === 'win32'
  const probe = isWin ? system32('where.exe') : 'which'
  try {
    const { stdout } = await execFileAsync(probe, [command], {
      timeout: 2500,
      windowsHide: true,
      // `where` also searches the folder it runs in.
      ...(isWin ? { cwd: system32() } : {}),
    })
    const first = stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0)
    return first ?? null
  } catch {
    return null
  }
}

/** Detects installed AI CLIs on the user's system PATH. */
export async function detectAiClis(): Promise<readonly AiCliInfo[]> {
  const uniqueCommands = [...new Set(CLI_DEFINITIONS.map((d) => d.command))]
  const resolvedPairs = await Promise.all(
    uniqueCommands.map(async (cmd) => [cmd, await resolveCommandPath(cmd)] as const),
  )
  const pathMap = new Map(resolvedPairs)

  return CLI_DEFINITIONS.map((def) => {
    const fallback = def.installedPath?.()
    const path = pathMap.get(def.command) ?? (fallback && existsSync(fallback) ? fallback : null)
    return {
      providerId: def.providerId,
      command: def.command,
      label: def.label,
      installed: path !== null,
      path,
      installCommand: def.installCommand,
    }
  })
}

export interface AiCliManagerPorts {
  readonly emitData: (sessionId: string, data: string) => void
  readonly emitExit: (sessionId: string, exitCode: number) => void
  readonly getCwd: () => string
}

const IMAGE_DATA_URL = /^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/]+={0,2})$/
/** Maximum decoded size of a single image pasted into an AI CLI session. */
export const MAX_CLI_IMAGE_BYTES = 15 * 1024 * 1024

interface SessionImageStore {
  readonly folder: string
  count: number
}

export class AiCliSessionManager {
  private readonly sessions = new Map<string, PtyProcess>()
  private readonly imageStores = new Map<string, SessionImageStore>()

  constructor(private readonly ports: AiCliManagerPorts) {}

  start(
    providerId: AiProviderId,
    cols: number,
    rows: number,
    mode: AiCliStartMode,
  ): AiCliSession | null {
    const def = CLI_BY_PROVIDER.get(providerId)
    if (!def) return null
    const spawnPty = loadSpawnPty()
    if (!spawnPty) return null

    const cwd = this.ports.getCwd() || homedir()
    const env: Record<string, string> = {
      ...shellEnvironment(process.env),
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
      FORCE_COLOR: '1',
    }
    delete env['ELECTRON_RUN_AS_NODE']
    // The session runs in the workspace: a `node.exe` planted there must not answer a CLI shim.
    env['NoDefaultCurrentDirectoryInExePath'] = '1'

    const safeCols = Math.max(20, Math.min(300, Math.round(cols)))
    const safeRows = Math.max(8, Math.min(120, Math.round(rows)))

    const isWin = process.platform === 'win32'
    const file = isWin ? powershellPath() : process.env['SHELL'] || '/bin/sh'
    const cmdLine =
      mode === 'install'
        ? isWin
          ? // Not $LASTEXITCODE: an installer that is a PowerShell script may leave it unset.
            `${def.installCommand}; if ($?) { ${def.launchWin} }`
          : `${def.installCommand} && ${def.launchPosix}`
        : isWin
          ? def.launchWin
          : def.launchPosix
    const args = isWin ? ['-NoLogo', '-NoExit', '-Command', cmdLine] : ['-lc', cmdLine]

    const pty = spawnPty(file, args, {
      name: 'xterm-256color',
      cols: safeCols,
      rows: safeRows,
      cwd,
      env,
      ...(isWin ? { useConpty: true } : {}),
    })

    const sessionId = randomUUID()
    this.sessions.set(sessionId, pty)

    pty.onData((data) => {
      if (this.sessions.has(sessionId)) this.ports.emitData(sessionId, data)
    })
    pty.onExit(({ exitCode }) => {
      if (this.sessions.delete(sessionId)) {
        this.cleanupImages(sessionId)
        this.ports.emitExit(sessionId, exitCode)
      }
    })

    return { sessionId, providerId, label: def.label, cwd }
  }

  write(sessionId: string, data: string): boolean {
    const pty = this.sessions.get(sessionId)
    if (!pty) return false
    pty.write(data)
    return true
  }

  resize(sessionId: string, cols: number, rows: number): boolean {
    const pty = this.sessions.get(sessionId)
    if (!pty) return false
    const safeCols = Math.max(20, Math.min(300, Math.round(cols)))
    const safeRows = Math.max(8, Math.min(120, Math.round(rows)))
    try {
      pty.resize(safeCols, safeRows)
      return true
    } catch {
      return false
    }
  }

  async saveImage(sessionId: string, dataUrl: string): Promise<string | null> {
    if (!this.sessions.has(sessionId)) return null
    const match = IMAGE_DATA_URL.exec(dataUrl)
    if (!match) return null
    const [, rawType, base64] = match
    if (!rawType || !base64) return null
    const bytes = Buffer.from(base64, 'base64')
    if (bytes.length === 0 || bytes.length > MAX_CLI_IMAGE_BYTES) return null

    let store = this.imageStores.get(sessionId)
    if (!store) {
      const folder = await mkdtemp(join(tmpdir(), 'planeto-cli-img-'))
      if (!this.sessions.has(sessionId)) {
        this.removeFolder(folder)
        return null
      }
      store = { folder, count: 0 }
      this.imageStores.set(sessionId, store)
    }

    store.count += 1
    const ext = rawType === 'jpeg' ? 'jpg' : rawType
    const filePath = join(store.folder, `paste-${store.count}.${ext}`)
    await writeFile(filePath, bytes)
    return filePath
  }

  private removeFolder(folder: string): void {
    try {
      rmSync(folder, { recursive: true, force: true })
    } catch {
      // File may still be open by the CLI; OS clears tmpdir later.
    }
  }

  private cleanupImages(sessionId: string): void {
    const store = this.imageStores.get(sessionId)
    if (!store) return
    this.imageStores.delete(sessionId)
    this.removeFolder(store.folder)
  }

  private terminatePty(pty: PtyProcess): void {
    const pid = (pty as unknown as { pid?: number }).pid
    if (process.platform === 'win32' && typeof pid === 'number' && pid > 0) {
      try {
        execFileSync(system32('taskkill.exe'), ['/PID', String(pid), '/T', '/F'], {
          windowsHide: true,
          timeout: 3000,
          stdio: 'ignore',
        })
      } catch {
        // Process may already have exited.
      }
    }
    try {
      pty.kill()
    } catch {
      // Ignore already-exited process.
    }
  }

  close(sessionId: string): boolean {
    const pty = this.sessions.get(sessionId)
    if (!pty) return false
    this.sessions.delete(sessionId)
    this.cleanupImages(sessionId)
    this.terminatePty(pty)
    return true
  }

  closeAll(): void {
    for (const [id, pty] of this.sessions) {
      this.sessions.delete(id)
      this.cleanupImages(id)
      this.terminatePty(pty)
    }
  }
}
