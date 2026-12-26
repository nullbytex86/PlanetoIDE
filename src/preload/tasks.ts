import {
  TASKS_EVENT,
  TASKS_INVOKE,
  type PlanetoTasksApi,
  type TaskAgentDoneEvent,
  type TaskAgentProgressEvent,
} from '@shared/tasks'
import { invoke, subscribe } from './bridge'

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

const isProgress = (v: unknown): v is TaskAgentProgressEvent =>
  isRecord(v) && typeof v['runId'] === 'string' && typeof v['text'] === 'string'

const isDone = (v: unknown): v is TaskAgentDoneEvent =>
  isRecord(v) && typeof v['runId'] === 'string' && typeof v['ok'] === 'boolean'

export const tasksApi: PlanetoTasksApi = {
  load: () => invoke(TASKS_INVOKE.load),
  save: (snapshot) => invoke(TASKS_INVOKE.save, snapshot),
  runAgent: (request) => invoke(TASKS_INVOKE.runAgent, request),
  runAgents: (requests) => invoke(TASKS_INVOKE.runAgents, requests),
  stopAgent: (runId) => invoke(TASKS_INVOKE.stopAgent, runId),
  onAgentProgress: (listener) => subscribe(TASKS_EVENT.agentProgress, isProgress, listener),
  onAgentDone: (listener) => subscribe(TASKS_EVENT.agentDone, isDone, listener),
}
