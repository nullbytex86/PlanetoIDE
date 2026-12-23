import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  EMPTY_TASKS_SNAPSHOT,
  TASK_AGENTS,
  TASK_EFFORTS,
  TASK_MODELS,
  TASK_PROMPT_LIMIT,
  TASKS_EVENT,
  TASKS_INVOKE,
  TASKS_INVOKE_ALLOWLIST,
  TASKS_MAX_BYTES,
  TASKS_SCHEMA_VERSION,
  type TaskAgent,
  type TaskAgentRunRequest,
  type TasksEventMap,
  type TasksInvokeMap,
  type TasksSnapshot,
} from '@shared/tasks'
import { failure, success } from '../core/ipc-guard'
import { localize } from '../core/localize'
import type { ToolContext, ToolDomain } from '../core/tool-domain'
import { AGENT_LABELS, startAgent, type AgentProcess } from './agent'

const isEmpty = (args: readonly unknown[]): args is [] => args.length === 0

function isSnapshot(args: readonly unknown[]): args is [TasksSnapshot] {
  if (args.length !== 1 || typeof args[0] !== 'object' || args[0] === null) return false
  const v = args[0] as Record<string, unknown>
  return (
    v['version'] === TASKS_SCHEMA_VERSION &&
    Array.isArray(v['projects']) &&
    Array.isArray(v['tasks'])
  )
}

function isRunRequest(args: readonly unknown[]): args is [TaskAgentRunRequest] {
  if (args.length !== 1 || typeof args[0] !== 'object' || args[0] === null) return false
  const v = args[0] as Record<string, unknown>
  return (
    typeof v['workspaceId'] === 'string' &&
    typeof v['runId'] === 'string' &&
    v['runId'].length > 0 &&
    (TASK_AGENTS as readonly unknown[]).includes(v['agent']) &&
    // The model and effort end up on a command line, so only the known names pass.
    (v['model'] === undefined ||
      (TASK_MODELS[v['agent'] as TaskAgent] as readonly unknown[]).includes(v['model'])) &&
    (v['effort'] === undefined ||
      (TASK_EFFORTS[v['agent'] as TaskAgent] as readonly unknown[]).includes(v['effort'])) &&
    typeof v['prompt'] === 'string' &&
    v['prompt'].length > 0 &&
    v['prompt'].length <= TASK_PROMPT_LIMIT
  )
}

const isRunId = (args: readonly unknown[]): args is [string] =>
  args.length === 1 && typeof args[0] === 'string' && args[0].length > 0

export function createTasksDomain(
  context: ToolContext<TasksEventMap>,
  userDataDir: string,
  start: typeof startAgent = startAgent,
): ToolDomain<TasksInvokeMap> {
  const filePath = join(userDataDir, 'tasks.json')
  // One at a time: two agents editing the same folder would overwrite each other.
  let active: { runId: string; workspaceId: string; process: AgentProcess | null } | null = null

  const finish = (runId: string, error?: string): void => {
    if (active?.runId !== runId) return
    active = null
    context.emit(TASKS_EVENT.agentDone, {
      runId,
      ok: error === undefined,
      ...(error === undefined ? {} : { error }),
    })
  }

  const stop = (error: string): void => {
    if (!active) return
    active.process?.kill()
    finish(active.runId, error)
  }

  return {
    allowlist: TASKS_INVOKE_ALLOWLIST,
    onWorkspaceClosed: (workspaceId) => {
      if (active?.workspaceId === workspaceId) stop(localize('The project was closed.'))
    },
    validators: {
      [TASKS_INVOKE.load]: isEmpty,
      [TASKS_INVOKE.save]: isSnapshot,
      [TASKS_INVOKE.runAgent]: isRunRequest,
      [TASKS_INVOKE.stopAgent]: isRunId,
    },
    handlers: {
      [TASKS_INVOKE.load]: async () => {
        try {
          const parsed = JSON.parse(await readFile(filePath, 'utf8')) as TasksSnapshot
          if (
            parsed &&
            parsed.version === TASKS_SCHEMA_VERSION &&
            Array.isArray(parsed.projects) &&
            Array.isArray(parsed.tasks)
          ) {
            return success(parsed)
          }
          return success(EMPTY_TASKS_SNAPSHOT)
        } catch {
          return success(EMPTY_TASKS_SNAPSHOT)
        }
      },
      [TASKS_INVOKE.save]: async (snapshot) => {
        try {
          const json = JSON.stringify(snapshot, null, 2)
          // Also stops a faulty renderer from filling the disk.
          if (Buffer.byteLength(json) > TASKS_MAX_BYTES) {
            return failure('TOO_LARGE', 'Tasks exceed the 32 MB limit.')
          }
          await mkdir(userDataDir, { recursive: true })
          const tmp = `${filePath}.tmp`
          await writeFile(tmp, json, 'utf8')
          await rename(tmp, filePath)
          return success()
        } catch {
          return failure('IO_ERROR', 'Tasks could not be saved to disk.')
        }
      },
      [TASKS_INVOKE.runAgent]: async ({ workspaceId, runId, agent, model, effort, prompt }) => {
        const workspace = context.getWorkspace(workspaceId)
        if (!workspace) return failure('NOT_FOUND', 'The project is no longer open.')
        if (active) return failure('NOT_AVAILABLE', 'AI is already working on another task.')
        const run = { runId, workspaceId, process: null as AgentProcess | null }
        active = run
        // Stop and closing the project both clear `active` while this is still waiting.
        const abandoned = (): boolean => active !== run

        try {
          const answer = await context.confirm({
            type: 'warning',
            buttons: [localize('Run'), localize('Cancel')],
            defaultId: 1,
            cancelId: 1,
            message: localize(`Let ${AGENT_LABELS[agent]} work on this task?`),
            detail: `${workspace.root}\n\n${localize(
              'The agent reads and changes files in this folder without asking about each one. Run it only in a project you trust.',
            )}`,
          })
          if (answer !== 0 || abandoned() || !context.getWorkspace(workspaceId)) {
            if (!abandoned()) active = null
            return success({ started: false })
          }

          const listeners = {
            progress: (text: string) => {
              if (!abandoned()) context.emit(TASKS_EVENT.agentProgress, { runId, text })
            },
            exit: (error?: string) =>
              finish(runId, error === undefined ? undefined : localize(error)),
          }
          const child = await start(agent, workspace.root, prompt, listeners, model, effort)
          if (!child) {
            if (!abandoned()) active = null
            return failure('NOT_AVAILABLE', 'The AI agent is not installed.')
          }
          if (abandoned()) {
            child.kill()
            return success({ started: false })
          }
          run.process = child
          return success({ started: true })
        } catch (error) {
          if (!abandoned()) active = null
          throw error
        }
      },
      [TASKS_INVOKE.stopAgent]: (runId) => {
        if (active?.runId === runId) stop(localize('Stopped.'))
        return success()
      },
    },
  }
}
