import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  EMPTY_TASKS_SNAPSHOT,
  TASK_AGENTS,
  TASK_EFFORTS,
  TASK_IMAGE_LIMIT,
  TASK_MODELS,
  TASK_PARALLEL_LIMIT,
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
import { isImageDataUrl } from './images'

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

const isImageList = (value: unknown): boolean =>
  Array.isArray(value) &&
  value.length <= TASK_IMAGE_LIMIT &&
  value.every((image: unknown) => isImageDataUrl((image as { dataUrl?: unknown } | null)?.dataUrl))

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
    (v['images'] === undefined || isImageList(v['images'])) &&
    typeof v['prompt'] === 'string' &&
    v['prompt'].length > 0 &&
    v['prompt'].length <= TASK_PROMPT_LIMIT
  )
}

/** One confirmation covers them all, so they must share the project and the agent it names. */
function isRunBatch(args: readonly unknown[]): args is [readonly TaskAgentRunRequest[]] {
  const batch = args[0]
  if (args.length !== 1 || !Array.isArray(batch)) return false
  if (batch.length === 0 || batch.length > TASK_PARALLEL_LIMIT) return false
  if (!batch.every((item) => isRunRequest([item]))) return false
  const requests = batch as TaskAgentRunRequest[]
  return (
    requests.every(
      (r) => r.workspaceId === requests[0]?.workspaceId && r.agent === requests[0]?.agent,
    ) && new Set(requests.map((r) => r.runId)).size === requests.length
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
  interface Run {
    readonly workspaceId: string
    process: AgentProcess | null
  }
  /** By run id. */
  const active = new Map<string, Run>()

  const finish = (runId: string, error?: string): void => {
    if (!active.delete(runId)) return
    context.emit(TASKS_EVENT.agentDone, {
      runId,
      ok: error === undefined,
      ...(error === undefined ? {} : { error }),
    })
  }

  const stop = (runId: string, error: string): void => {
    active.get(runId)?.process?.kill()
    finish(runId, error)
  }

  /** Asks once, then starts an agent for each request. */
  const launch = async (requests: readonly TaskAgentRunRequest[]) => {
    const { workspaceId, agent } = requests[0] as TaskAgentRunRequest
    const workspace = context.getWorkspace(workspaceId)
    if (!workspace) return failure('NOT_FOUND', 'The project is no longer open.')
    if (
      active.size + requests.length > TASK_PARALLEL_LIMIT ||
      requests.some(({ runId }) => active.has(runId))
    ) {
      return failure('NOT_AVAILABLE', 'AI is already working on as many tasks as it can.')
    }
    const runs = requests.map((request) => {
      const run: Run = { workspaceId, process: null }
      active.set(request.runId, run)
      return { request, run }
    })
    // Stop and closing the project both remove a run while this is still waiting.
    const abandoned = (runId: string, run: Run): boolean => active.get(runId) !== run
    const release = (): void => {
      for (const { request, run } of runs) {
        if (!run.process && !abandoned(request.runId, run)) active.delete(request.runId)
      }
    }

    try {
      const answer = await context.confirm({
        type: 'warning',
        buttons: [localize('Run'), localize('Cancel')],
        defaultId: 1,
        cancelId: 1,
        message: localize(
          requests.length === 1
            ? `Let ${AGENT_LABELS[agent]} work on this task?`
            : `Let ${AGENT_LABELS[agent]} work on ${requests.length} tasks at once?`,
        ),
        detail: `${workspace.root}\n\n${localize(
          'The agent changes files and runs commands without asking about each one, also outside this folder. Run it only in a project and on a task you trust.',
        )}`,
      })
      if (answer !== 0 || !context.getWorkspace(workspaceId)) {
        release()
        return success({ started: false })
      }

      let started = 0
      for (const { request, run } of runs) {
        const { runId, model, effort, prompt, images } = request
        if (abandoned(runId, run)) continue
        const listeners = {
          progress: (text: string) => {
            if (!abandoned(runId, run)) context.emit(TASKS_EVENT.agentProgress, { runId, text })
          },
          exit: (error?: string) =>
            finish(runId, error === undefined ? undefined : localize(error)),
        }
        let child: AgentProcess | null
        try {
          child = await start(agent, workspace.root, prompt, listeners, model, effort, images)
        } catch (error) {
          // Once another agent is running, only this task has failed.
          if (started === 0) throw error
          child = null
        }
        if (!child) {
          if (started === 0) {
            release()
            return failure('NOT_AVAILABLE', 'The AI agent is not installed.')
          }
          finish(runId, localize('The AI agent could not be started.'))
        } else if (abandoned(runId, run)) {
          child.kill()
        } else {
          run.process = child
          started += 1
        }
      }
      return success({ started: started > 0 })
    } catch (error) {
      release()
      throw error
    }
  }

  return {
    allowlist: TASKS_INVOKE_ALLOWLIST,
    onWorkspaceClosed: (workspaceId) => {
      for (const [runId, run] of active) {
        if (run.workspaceId === workspaceId) stop(runId, localize('The project was closed.'))
      }
    },
    validators: {
      [TASKS_INVOKE.load]: isEmpty,
      [TASKS_INVOKE.save]: isSnapshot,
      [TASKS_INVOKE.runAgent]: isRunRequest,
      [TASKS_INVOKE.runAgents]: isRunBatch,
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
      [TASKS_INVOKE.runAgent]: (request) => launch([request]),
      [TASKS_INVOKE.runAgents]: (requests) => launch(requests),
      [TASKS_INVOKE.stopAgent]: (runId) => {
        stop(runId, localize('Stopped.'))
        return success()
      },
    },
  }
}
