import { homedir } from 'node:os'
import {
  AI_EVENT,
  AI_INVOKE,
  AI_INVOKE_ALLOWLIST,
  AI_WORK_MODES,
  type AiCliStartMode,
  type AiEventMap,
  type AiInvokeMap,
  type AiProviderId,
  type AiProviderSaveInput,
  type AiProviderSendRequest,
  type AiWorkMode,
} from '@shared/ai'
import { failure, success } from '../core/ipc-guard'
import type { ToolContext, ToolDomain } from '../core/tool-domain'
import { fetchProviderModels, isValidProviderId, streamProviderMessage } from './client'
import { AiCliSessionManager, detectAiClis } from './cliSessions'
import { AiSecretStore } from './secrets'
import { localize } from '../core/localize'

const isEmpty = (args: readonly unknown[]): args is [] => args.length === 0
const isProviderArg = (args: readonly unknown[]): args is [AiProviderId] =>
  args.length === 1 && isValidProviderId(args[0])
const isRequestIdArg = (args: readonly unknown[]): args is [string] =>
  args.length === 1 && typeof args[0] === 'string' && args[0].length > 0

const isCliStartArg = (
  args: readonly unknown[],
): args is [AiProviderId, number, number, AiCliStartMode] =>
  args.length === 4 &&
  isValidProviderId(args[0]) &&
  typeof args[1] === 'number' &&
  Number.isFinite(args[1]) &&
  typeof args[2] === 'number' &&
  Number.isFinite(args[2]) &&
  (args[3] === 'run' || args[3] === 'install')

const isCliWriteArg = (args: readonly unknown[]): args is [string, string] =>
  args.length === 2 &&
  typeof args[0] === 'string' &&
  args[0].length > 0 &&
  typeof args[1] === 'string'

const MAX_CLI_IMAGE_DATA_URL_LENGTH = 21 * 1024 * 1024

const isCliSaveImageArg = (args: readonly unknown[]): args is [string, string] =>
  args.length === 2 &&
  typeof args[0] === 'string' &&
  args[0].length > 0 &&
  typeof args[1] === 'string' &&
  args[1].length > 0 &&
  args[1].length <= MAX_CLI_IMAGE_DATA_URL_LENGTH &&
  args[1].startsWith('data:image/')

const isCliResizeArg = (args: readonly unknown[]): args is [string, number, number] =>
  args.length === 3 &&
  typeof args[0] === 'string' &&
  args[0].length > 0 &&
  typeof args[1] === 'number' &&
  Number.isFinite(args[1]) &&
  typeof args[2] === 'number' &&
  Number.isFinite(args[2])

function isSaveInput(args: readonly unknown[]): args is [AiProviderSaveInput] {
  if (args.length !== 1 || typeof args[0] !== 'object' || args[0] === null) return false
  const v = args[0] as Record<string, unknown>
  if (!isValidProviderId(v['id'])) return false
  if (v['apiKey'] !== undefined && typeof v['apiKey'] !== 'string') return false
  if (v['baseUrl'] !== undefined && typeof v['baseUrl'] !== 'string') return false
  if (v['defaultModel'] !== undefined && typeof v['defaultModel'] !== 'string') return false
  return true
}

function isSendRequest(args: readonly unknown[]): args is [AiProviderSendRequest] {
  if (args.length !== 1 || typeof args[0] !== 'object' || args[0] === null) return false
  const v = args[0] as Record<string, unknown>
  if (typeof v['requestId'] !== 'string' || v['requestId'].length === 0) return false
  if (!isValidProviderId(v['providerId'])) return false
  if (typeof v['modelId'] !== 'string' || v['modelId'].length === 0) return false
  if (typeof v['mode'] !== 'string' || !(AI_WORK_MODES as readonly string[]).includes(v['mode']))
    return false
  if (!Array.isArray(v['messages'])) return false
  return true
}

export function createAiDomain(
  context: ToolContext<AiEventMap>,
  userDataDir: string,
): ToolDomain<AiInvokeMap> {
  const store = new AiSecretStore(userDataDir)
  const inflight = new Map<string, AbortController>()
  let activeWorkspaceRoot: string | null = null

  const cliManager = new AiCliSessionManager({
    emitData: (sessionId, data) => context.emit(AI_EVENT.cliData, { sessionId, data }),
    emitExit: (sessionId, exitCode) => context.emit(AI_EVENT.cliExit, { sessionId, exitCode }),
    getCwd: () => activeWorkspaceRoot ?? homedir(),
  })

  return {
    allowlist: AI_INVOKE_ALLOWLIST,
    onWorkspaceOpened: (workspace) => {
      activeWorkspaceRoot = workspace.root
    },
    onWorkspaceClosed: () => {
      activeWorkspaceRoot = null
      cliManager.closeAll()
    },
    validators: {
      [AI_INVOKE.listProviders]: isEmpty,
      [AI_INVOKE.saveProvider]: isSaveInput,
      [AI_INVOKE.clearKey]: isProviderArg,
      [AI_INVOKE.testConnection]: isProviderArg,
      [AI_INVOKE.fetchModels]: isProviderArg,
      [AI_INVOKE.send]: isSendRequest,
      [AI_INVOKE.abort]: isRequestIdArg,
      [AI_INVOKE.cliList]: isEmpty,
      [AI_INVOKE.cliStart]: isCliStartArg,
      [AI_INVOKE.cliWrite]: isCliWriteArg,
      [AI_INVOKE.cliResize]: isCliResizeArg,
      [AI_INVOKE.cliClose]: isRequestIdArg,
      [AI_INVOKE.cliSaveImage]: isCliSaveImageArg,
    },
    handlers: {
      [AI_INVOKE.listProviders]: async () => success(await store.listStatuses()),
      [AI_INVOKE.saveProvider]: async (input) => success(await store.save(input)),
      [AI_INVOKE.clearKey]: async (providerId) => {
        await store.clearKey(providerId)
        return success(await store.statusOf(providerId))
      },
      [AI_INVOKE.testConnection]: async (providerId) => {
        const { status, key } = await store.credentials(providerId)
        try {
          const models = await fetchProviderModels(status, key)
          return success({
            ok: true,
            message: localize(`Connected (${models.length} models discovered).`),
          })
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Connection failed.'
          return success({ ok: false, message: localize(msg) })
        }
      },
      [AI_INVOKE.fetchModels]: async (providerId) => {
        const { status, key } = await store.credentials(providerId)
        try {
          const models = await fetchProviderModels(status, key)
          return success(models)
        } catch (err: unknown) {
          return failure('IO_ERROR', err instanceof Error ? err.message : 'Could not fetch models.')
        }
      },
      [AI_INVOKE.send]: async (request) => {
        const { status, key } = await store.credentials(request.providerId)
        const controller = new AbortController()
        inflight.set(request.requestId, controller)

        void streamProviderMessage(status, key, request, controller.signal, (text) => {
          context.emit(AI_EVENT.chunk, { requestId: request.requestId, text })
        })
          .then(() => {
            inflight.delete(request.requestId)
            context.emit(AI_EVENT.done, { requestId: request.requestId, ok: true })
          })
          .catch((err: unknown) => {
            inflight.delete(request.requestId)
            if (controller.signal.aborted) {
              context.emit(AI_EVENT.done, { requestId: request.requestId, ok: true })
              return
            }
            context.emit(AI_EVENT.done, {
              requestId: request.requestId,
              ok: false,
              error: localize(err instanceof Error ? err.message : 'Streaming failed.'),
            })
          })

        return success()
      },
      [AI_INVOKE.abort]: (requestId) => {
        const controller = inflight.get(requestId)
        if (controller) {
          controller.abort()
          inflight.delete(requestId)
        }
        return success()
      },
      [AI_INVOKE.cliList]: async () => success(await detectAiClis()),
      [AI_INVOKE.cliStart]: (providerId, cols, rows, mode) => {
        const session = cliManager.start(providerId, cols, rows, mode)
        return session
          ? success(session)
          : failure('NOT_AVAILABLE', 'Could not start AI CLI session on this system.')
      },
      [AI_INVOKE.cliWrite]: (sessionId, data) =>
        cliManager.write(sessionId, data)
          ? success()
          : failure('NOT_FOUND', 'CLI session is no longer active.'),
      [AI_INVOKE.cliResize]: (sessionId, cols, rows) =>
        cliManager.resize(sessionId, cols, rows)
          ? success()
          : failure('NOT_FOUND', 'CLI session is no longer active.'),
      [AI_INVOKE.cliClose]: (sessionId) => {
        cliManager.close(sessionId)
        return success()
      },
      [AI_INVOKE.cliSaveImage]: async (sessionId, dataUrl) => {
        try {
          const path = await cliManager.saveImage(sessionId, dataUrl)
          return path
            ? success({ path })
            : failure('INVALID_ARGUMENT', 'Could not save clipboard image for this CLI session.')
        } catch (err: unknown) {
          return failure(
            'IO_ERROR',
            err instanceof Error ? err.message : 'Could not save clipboard image.',
          )
        }
      },
    },
  }
}

export type { AiWorkMode }
