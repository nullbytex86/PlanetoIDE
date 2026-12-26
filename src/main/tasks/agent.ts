/** Runs a terminal AI agent on one task, without a window of its own. */
import { execFile, execFileSync, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { extname } from 'node:path'
import { createInterface } from 'node:readline'
import { promisify, stripVTControlCharacters } from 'node:util'
import { TASK_EFFORTS, type TaskAgent, type TaskEffort, type TaskImage } from '@shared/tasks'
import { antigravityPath } from '../ai/antigravity'
import { localize } from '../core/localize'
import { system32 } from '../core/system32'
import { shellEnvironment } from '../terminal/environment'
import { loadSpawnPty } from '../terminal/pty'
import type { SpawnPty } from '../terminal/sessions'
import { watchWorkspace } from '../workspace/watcher'
import { imageArgs, promptWithImages, stageImages } from './images'

const execFileAsync = promisify(execFile)

const MAX_PROGRESS_LENGTH = 300
const SHIM_EXTENSIONS = ['.cmd', '.bat']
const STOPPED_WITH_ERROR = 'The AI agent stopped with an error.'
const NO_ANSWER =
  'Antigravity CLI finished without an answer. Run agy in a terminal and check that you are signed in.'
const ANSWERS_AT_END = 'Antigravity CLI is working. It writes its answer when it finishes.'
const COMMAND_DENIED =
  'Antigravity CLI was not allowed to run a command, so it did not finish the task. Allow that command under permissions.allow in the settings.json of agy, or choose another AI.'
/** How agy starts the line saying it gave up. It still exits with code 0. */
const GAVE_UP = /^agy: no output produced\b/
/** Wide, so the pseudoconsole does not wrap the lines of the answer. */
const TERMINAL_SIZE = { cols: 1000, rows: 50 }
/** How long an unfinished line, such as a sign-in question, waits for its end before it is shown. */
export const UNFINISHED_LINE_DELAY_MS = 500

export const AGENT_LABELS: Readonly<Record<TaskAgent, string>> = {
  claude: 'Claude Code',
  codex: 'OpenAI Codex',
  gemini: 'Antigravity CLI (Gemini)',
}

const AGENT_COMMANDS: Readonly<Record<TaskAgent, string>> = {
  claude: 'claude',
  codex: 'codex',
  gemini: 'agy',
}

/**
 * Fixed arguments only. Claude and Codex read the task text from stdin; Antigravity CLI takes it
 * as the last argument, so it is never started through a shell.
 * Settings and MCP servers that a project brings with it are left out for Claude.
 * Nobody can answer a permission question here, so each agent may run commands, such as tests,
 * without asking. The user agrees to that before the run starts.
 */
export const AGENT_ARGS: Readonly<Record<TaskAgent, readonly string[]>> = {
  claude: [
    '-p',
    '--permission-mode',
    'bypassPermissions',
    '--setting-sources',
    'user',
    '--strict-mcp-config',
    '--output-format',
    'stream-json',
    '--verbose',
  ],
  codex: [
    'exec',
    '--dangerously-bypass-approvals-and-sandbox',
    '--skip-git-repo-check',
    '--color',
    'never',
    '--json',
  ],
  // The default time limit is too short for a whole task.
  gemini: [
    '--mode',
    'accept-edits',
    '--dangerously-skip-permissions',
    '--print-timeout',
    '60m',
    '--print',
  ],
}

/** How each agent is told how hard to think. */
export function effortArgs(agent: TaskAgent, effort: TaskEffort): readonly string[] {
  return TASK_EFFORTS[agent].includes(effort) ? ['--effort', effort] : []
}

/** `model` and `effort` must be checked against `TASK_MODELS` and `TASK_EFFORTS` before. */
export function agentArgs(
  agent: TaskAgent,
  prompt: string,
  model?: string,
  effort?: TaskEffort,
  extra: readonly string[] = [],
): readonly string[] {
  const effortFlags = effort ? effortArgs(agent, effort) : []
  // Its prompt is the value of the last fixed argument, so nothing may come between them.
  if (agent === 'gemini') return [...effortFlags, ...extra, ...AGENT_ARGS.gemini, prompt]
  const args = [
    ...AGENT_ARGS[agent],
    ...(model ? ['--model', model] : []),
    ...effortFlags,
    ...extra,
  ]
  // `-` tells Codex to read the task from stdin, and comes after all options.
  return agent === 'codex' ? [...args, '-'] : args
}

/** For the command line of cmd.exe, where a path may hold spaces or `&`. */
export const quoteForShim = (arg: string): string =>
  /^[\w.=:\\/-]+$/.test(arg) ? arg : `"${arg}"`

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

/** One line of JSON output. Antigravity CLI prints plain text, read by `runInTerminal`. */
export function parseAgentLine(agent: 'claude' | 'codex', line: string): AgentOutput {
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

async function findOnPath(command: string): Promise<string | null> {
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

async function resolveProgram(agent: TaskAgent): Promise<string | null> {
  const found = await findOnPath(AGENT_COMMANDS[agent])
  if (agent !== 'gemini') return found
  // Its arguments hold the task text, which must not reach cmd.exe through a batch shim.
  if (found && !SHIM_EXTENSIONS.includes(extname(found).toLowerCase())) return found
  const installed = antigravityPath()
  return existsSync(installed) ? installed : null
}

/** Kills the whole tree on Windows: a shim and the tools the agent started outlive their parent. */
function killTree(pid: number | undefined): boolean {
  if (process.platform !== 'win32' || pid === undefined) return false
  try {
    execFileSync(system32('taskkill.exe'), ['/PID', String(pid), '/T', '/F'], {
      windowsHide: true,
      timeout: 3000,
      stdio: 'ignore',
    })
    return true
  } catch {
    // Already exited.
    return false
  }
}

/** The lines a pseudoconsole printed, without its drawing commands. */
function terminalLines(chunk: string): string[] {
  /* eslint-disable no-control-regex */
  const text = chunk
    .replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, '')
    // The pseudoconsole moves the cursor where the program printed line breaks or spaces.
    .replace(/\x1b\[[\d;]*H/g, '\n')
    .replace(/\x1b\[\d*C/g, ' ')
  /* eslint-enable no-control-regex */
  return stripVTControlCharacters(text).split(/[\r\n]+/)
}

/**
 * Antigravity CLI prints nothing in print mode unless its output is a terminal, so it gets a
 * pseudoconsole instead of pipes.
 */
export function runInTerminal(
  spawnPty: SpawnPty,
  program: string,
  args: readonly string[],
  options: { readonly cwd: string; readonly env: Record<string, string> },
  listeners: AgentListeners,
): AgentProcess {
  const pty = spawnPty(program, [...args], {
    name: 'xterm-256color',
    ...TERMINAL_SIZE,
    cwd: options.cwd,
    env: options.env,
    ...(process.platform === 'win32' ? { useConpty: true } : {}),
  })
  let pending = ''
  let report = ''
  let exited = false
  let failure: string | undefined
  let unfinished: ReturnType<typeof setTimeout> | undefined
  const read =(chunk: string): void => {
    for (const line of terminalLines(chunk)) {
      const text = line.trim()
      if (!text) continue
      if (GAVE_UP.test(text)) failure = text.includes('permission') ? COMMAND_DENIED : NO_ANSWER
      // The end of the answer says the most, so that is what stays.
      report = `${report}\n${text}`.trim().slice(-MAX_PROGRESS_LENGTH)
      listeners.progress(clip(text))
    }
  }
  const showUnfinished = (): void => {
    const text = terminalLines(pending).map(clip).filter(Boolean).at(-1)
    if (text) listeners.progress(text)
  }
  const release = (): void => {
    try {
      pty.kill()
    } catch {
      // Already gone.
    }
  }

  listeners.progress(localize(ANSWERS_AT_END))
  pty.onData((data) => {
    pending += data
    const end = pending.lastIndexOf('\n')
    if (end >= 0) {
      read(pending.slice(0, end))
      pending = pending.slice(end + 1)
    }
    clearTimeout(unfinished)
    if (pending) unfinished = setTimeout(showUnfinished, UNFINISHED_LINE_DELAY_MS)
  })
  pty.onExit(({ exitCode }) => {
    exited = true
    clearTimeout(unfinished)
    read(pending)
    // What stays on the task is the end of the whole answer, not only its last line.
    if (report) listeners.progress(report)
    // Releases the pseudoconsole.
    release()
    if (failure) listeners.exit(failure)
    else if (exitCode !== 0) listeners.exit(report || STOPPED_WITH_ERROR)
    else listeners.exit(report ? undefined : NO_ANSWER)
  })

  return {
    kill: () => {
      if (exited) return
      killTree(pty.pid)
      release()
    },
  }
}

/** Shows which files change, for an agent that says nothing while it works. */
function reportChanges(cwd: string, progress: AgentListeners['progress']): () => void {
  return watchWorkspace(cwd, '', (change) => {
    const path = change.type === 'changed' ? change.paths.at(-1) : undefined
    if (path) progress(clip(localize(`Changed in the project: ${path}`)))
  })
}

export async function startAgent(
  agent: TaskAgent,
  cwd: string,
  prompt: string,
  listeners: AgentListeners,
  model?: string,
  effort?: TaskEffort,
  images?: readonly TaskImage[],
): Promise<AgentProcess | null> {
  if (!images?.length) return startProcess(agent, cwd, prompt, listeners, model, effort)

  const staged = await stageImages(images)
  const cleaningUp: AgentListeners = {
    progress: listeners.progress,
    exit: (error) => {
      staged.remove()
      listeners.exit(error)
    },
  }
  try {
    const started = await startProcess(
      agent,
      cwd,
      promptWithImages(prompt, staged.files),
      cleaningUp,
      model,
      effort,
      imageArgs(agent, staged),
    )
    if (!started) staged.remove()
    return started
  } catch (error) {
    staged.remove()
    throw error
  }
}

async function startProcess(
  agent: TaskAgent,
  cwd: string,
  prompt: string,
  listeners: AgentListeners,
  model?: string,
  effort?: TaskEffort,
  extra?: readonly string[],
): Promise<AgentProcess | null> {
  const program = await resolveProgram(agent)
  if (!program) return null

  const env = shellEnvironment(process.env)
  // The agent runs in the workspace: a `node.exe` planted there must not answer a CLI shim.
  env['NoDefaultCurrentDirectoryInExePath'] = '1'

  const args = agentArgs(agent, prompt, model, effort, extra)
  if (agent === 'gemini') {
    const spawnPty = loadSpawnPty()
    if (!spawnPty) return null
    let stopWatching = (): void => undefined
    const terminal = runInTerminal(
      spawnPty,
      program,
      args,
      { cwd, env },
      {
        progress: listeners.progress,
        exit: (error) => {
          stopWatching()
          listeners.exit(error)
        },
      },
    )
    stopWatching = reportChanges(cwd, listeners.progress)
    return {
      kill: () => {
        stopWatching()
        terminal.kill()
      },
    }
  }
  const options = { cwd, env, windowsHide: true }
  // A batch shim only runs through cmd.exe. The arguments are known values or paths made here.
  const child = SHIM_EXTENSIONS.includes(extname(program).toLowerCase())
    ? spawn(system32('cmd.exe'), ['/d', '/s', '/c', `""${program}" ${args.map(quoteForShim).join(' ')}"`], {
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
      if (!killTree(child.pid)) child.kill()
    },
  }
}
