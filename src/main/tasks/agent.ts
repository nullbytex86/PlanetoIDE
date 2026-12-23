/** Runs a terminal AI agent on one task, without a window of its own. */
import { execFile, execFileSync, spawn } from 'node:child_process'
import { extname } from 'node:path'
import { createInterface } from 'node:readline'
import { promisify } from 'node:util'
import type { TaskAgent, TaskEffort } from '@shared/tasks'
import { system32 } from '../core/system32'
import { shellEnvironment } from '../terminal/environment'

const execFileAsync = promisify(execFile)

const MAX_PROGRESS_LENGTH = 300
const SHIM_EXTENSIONS = ['.cmd', '.bat']
const STOPPED_WITH_ERROR = 'The AI agent stopped with an error.'

export const AGENT_LABELS: Readonly<Record<TaskAgent, string>> = {
  claude: 'Claude Code',
  codex: 'OpenAI Codex',
}

/**
 * Fixed arguments only: the task text goes through stdin, so it never reaches a command line.
 * Settings and MCP servers that a project brings with it are left out for Claude.
 */
export const AGENT_ARGS: Readonly<Record<TaskAgent, readonly string[]>> = {
  claude: [
    '-p',
    '--permission-mode',
    'acceptEdits',
    '--setting-sources',
    'user',
    '--strict-mcp-config',
    '--output-format',
    'stream-json',
    '--verbose',
  ],
  codex: [
    'exec',
    '--sandbox',
    'workspace-write',
    '--skip-git-repo-check',
    '--color',
    'never',
    '--json',
    '-',
  ],
}

/** How each agent is told how hard to think. */
export function effortArgs(agent: TaskAgent, effort: TaskEffort): readonly string[] {
  // Codex takes a config override; unquoted, so it passes through cmd.exe unchanged.
  return agent === 'claude' ? ['--effort', effort] : ['-c', `model_reasoning_effort=${effort}`]
}

export interface AgentListeners {
  readonly progress: (text: string) => void
  /** `undefined` means the agent finished its work. Called once. */
  readonly exit: (error?: string) => void
}

export interface AgentProcess {
  kill(): void
}

export interface AgentOutput {
  readonly progress: readonly string[]
  readonly error?: string
}

type Json = Record<string, unknown>

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null

const clip = (text: string): string => text.trim().slice(0, MAX_PROGRESS_LENGTH)

const failed = (message: unknown): AgentOutput => ({
  progress: [],
  error: typeof message === 'string' && message ? clip(message) : STOPPED_WITH_ERROR,
})

function parseClaude(event: Json): AgentOutput {
  if (event['type'] === 'result') {
    return event['is_error'] === true ? failed(event['result']) : { progress: [] }
  }
  const message = event['message']
  if (event['type'] !== 'assistant' || !isObject(message) || !Array.isArray(message['content']))
    return { progress: [] }

  const progress: string[] = []
  for (const block of message['content'] as unknown[]) {
    if (!isObject(block)) continue
    if (block['type'] === 'text' && typeof block['text'] === 'string') {
      progress.push(clip(block['text']))
    } else if (block['type'] === 'tool_use' && typeof block['name'] === 'string') {
      const input = isObject(block['input']) ? block['input'] : {}
      const target = input['file_path'] ?? input['pattern'] ?? input['command']
      progress.push(clip(`${block['name']} ${typeof target === 'string' ? target : ''}`))
    }
  }
  return { progress: progress.filter(Boolean) }
}

function parseCodex(event: Json): AgentOutput {
  if (event['type'] === 'turn.failed') {
    const error = event['error']
    return failed(isObject(error) ? error['message'] : undefined)
  }
  const item = event['item']
  if (event['type'] !== 'item.completed' || !isObject(item)) return { progress: [] }
  if (item['type'] === 'agent_message' && typeof item['text'] === 'string')
    return { progress: [clip(item['text'])] }
  if (typeof item['command'] === 'string') return { progress: [clip(item['command'])] }
  if (!Array.isArray(item['changes'])) return { progress: [] }
  return {
    progress: (item['changes'] as unknown[]).flatMap((change) =>
      isObject(change) && typeof change['path'] === 'string' ? [clip(change['path'])] : [],
    ),
  }
}

/** One line of the agent's JSON output. Anything else is ignored. */
export function parseAgentLine(agent: TaskAgent, line: string): AgentOutput {
  let event: unknown
  try {
    event = JSON.parse(line)
  } catch {
    return { progress: [] }
  }
  if (!isObject(event)) return { progress: [] }
  return agent === 'claude' ? parseClaude(event) : parseCodex(event)
}

/** Picks what can be started from the lines `where` or `which` printed. */
export function pickProgram(output: string, platform: NodeJS.Platform): string | null {
  const found = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  // npm also installs an extensionless shell script, which Windows cannot run.
  const usable =
    platform === 'win32'
      ? found.find((line) => ['.exe', ...SHIM_EXTENSIONS].includes(extname(line).toLowerCase()))
      : found[0]
  return usable ?? null
}

async function resolveProgram(command: string): Promise<string | null> {
  const isWin = process.platform === 'win32'
  try {
    const { stdout } = await execFileAsync(isWin ? system32('where.exe') : 'which', [command], {
      timeout: 2500,
      windowsHide: true,
      // `where` also searches the folder it runs in.
      ...(isWin ? { cwd: system32() } : {}),
    })
    return pickProgram(stdout, process.platform)
  } catch {
    return null
  }
}

export async function startAgent(
  agent: TaskAgent,
  cwd: string,
  prompt: string,
  listeners: AgentListeners,
  model?: string,
  effort?: TaskEffort,
): Promise<AgentProcess | null> {
  const program = await resolveProgram(agent)
  if (!program) return null

  const env = shellEnvironment(process.env)
  // The agent runs in the workspace: a `node.exe` planted there must not answer a CLI shim.
  env['NoDefaultCurrentDirectoryInExePath'] = '1'

  // `model` and `effort` were checked against `TASK_MODELS` and `TASK_EFFORTS`.
  const args = [
    ...AGENT_ARGS[agent],
    ...(model ? ['--model', model] : []),
    ...(effort ? effortArgs(agent, effort) : []),
  ]
  const options = { cwd, env, windowsHide: true }
  // A batch shim only runs through cmd.exe. Its path is quoted; the arguments are known values.
  const child = SHIM_EXTENSIONS.includes(extname(program).toLowerCase())
    ? spawn(system32('cmd.exe'), ['/d', '/s', '/c', `""${program}" ${args.join(' ')}"`], {
        ...options,
        windowsVerbatimArguments: true,
      })
    : spawn(program, args, options)

  let reported: string | undefined
  let done = false
  const exit = (error?: string): void => {
    if (done) return
    done = true
    listeners.exit(error)
  }

  createInterface({ input: child.stdout }).on('line', (line) => {
    const output = parseAgentLine(agent, line)
    for (const text of output.progress) listeners.progress(text)
    if (output.error) reported = output.error
  })
  let stderr = ''
  child.stderr.on('data', (data: Buffer) => {
    stderr = (stderr + data.toString('utf8')).slice(-MAX_PROGRESS_LENGTH)
  })
  child.on('error', () => exit('The AI agent could not be started.'))
  child.on('close', (code) => {
    if (reported) exit(reported)
    else if (code === 0) exit()
    else exit(stderr.trim() || STOPPED_WITH_ERROR)
  })
  child.stdin.on('error', () => undefined)
  child.stdin.end(prompt, 'utf8')

  return {
    kill: () => {
      if (process.platform === 'win32' && child.pid !== undefined) {
        try {
          // The whole tree: a shim and the tools the agent started would outlive their parent.
          execFileSync(system32('taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], {
            windowsHide: true,
            timeout: 3000,
            stdio: 'ignore',
          })
          return
        } catch {
          // Already exited.
        }
      }
      child.kill()
    },
  }
}
