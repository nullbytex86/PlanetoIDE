import {
  AI_EVENT,
  AI_INVOKE,
  type AiCliDataEvent,
  type AiCliExitEvent,
  type AiStreamChunkEvent,
  type AiStreamDoneEvent,
  type PlanetoAiApi,
} from '@shared/ai'
import { invoke, subscribe } from './bridge'

const isChunk = (v: unknown): v is AiStreamChunkEvent =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as Record<string, unknown>)['requestId'] === 'string' &&
  typeof (v as Record<string, unknown>)['text'] === 'string'

const isDone = (v: unknown): v is AiStreamDoneEvent =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as Record<string, unknown>)['requestId'] === 'string' &&
  typeof (v as Record<string, unknown>)['ok'] === 'boolean'

const isCliData = (v: unknown): v is AiCliDataEvent =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as Record<string, unknown>)['sessionId'] === 'string' &&
  typeof (v as Record<string, unknown>)['data'] === 'string'

const isCliExit = (v: unknown): v is AiCliExitEvent =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as Record<string, unknown>)['sessionId'] === 'string' &&
  typeof (v as Record<string, unknown>)['exitCode'] === 'number'

export const aiApi: PlanetoAiApi = {
  listProviders: () => invoke(AI_INVOKE.listProviders),
  saveProvider: (input) => invoke(AI_INVOKE.saveProvider, input),
  clearKey: (providerId) => invoke(AI_INVOKE.clearKey, providerId),
  testConnection: (providerId) => invoke(AI_INVOKE.testConnection, providerId),
  fetchModels: (providerId) => invoke(AI_INVOKE.fetchModels, providerId),
  send: (request) => invoke(AI_INVOKE.send, request),
  abort: (requestId) => invoke(AI_INVOKE.abort, requestId),
  listClis: () => invoke(AI_INVOKE.cliList),
  startCli: (providerId, cols, rows, mode = 'run') =>
    invoke(AI_INVOKE.cliStart, providerId, cols, rows, mode),
  writeCli: (sessionId, data) => invoke(AI_INVOKE.cliWrite, sessionId, data),
  resizeCli: (sessionId, cols, rows) => invoke(AI_INVOKE.cliResize, sessionId, cols, rows),
  closeCli: (sessionId) => invoke(AI_INVOKE.cliClose, sessionId),
  saveCliImage: (sessionId, dataUrl) => invoke(AI_INVOKE.cliSaveImage, sessionId, dataUrl),
  onChunk: (listener) => subscribe(AI_EVENT.chunk, isChunk, listener),
  onDone: (listener) => subscribe(AI_EVENT.done, isDone, listener),
  onCliData: (listener) => subscribe(AI_EVENT.cliData, isCliData, listener),
  onCliExit: (listener) => subscribe(AI_EVENT.cliExit, isCliExit, listener),
}
