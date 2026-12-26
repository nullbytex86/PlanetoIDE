import type { AiMessage, OperationResult, Unsubscribe } from './types'

export const AI_PROVIDER_IDS = [
  'anthropic',
  'openai',
  'gemini',
  'copilot',
  'openrouter',
  'deepseek',
  'mistral',
  'xai',
  'ollama',
  'lmstudio',
  'lemonade',
  'custom',
] as const

export type AiProviderId = (typeof AI_PROVIDER_IDS)[number]

export const AI_WORK_MODES = ['ask', 'plan', 'edit', 'agent', 'review'] as const
export type AiWorkMode = (typeof AI_WORK_MODES)[number]

export interface AiProviderStatus {
  readonly id: AiProviderId
  readonly name: string
  readonly shortName: string
  readonly kind: 'cloud' | 'local'
  readonly requiresKey: boolean
  readonly baseUrl: string
  readonly defaultModel: string
  readonly hasKey: boolean
  readonly connected: boolean
  readonly note?: string
}

export interface AiProviderSaveInput {
  readonly id: AiProviderId
  readonly apiKey?: string
  readonly baseUrl?: string
  readonly defaultModel?: string
}

export interface AiDiscoveredModel {
  readonly id: string
  readonly label: string
  readonly providerId: AiProviderId
}

export interface AiProviderSendRequest {
  readonly requestId: string
  readonly providerId: AiProviderId
  readonly modelId: string
  readonly mode: AiWorkMode
  readonly systemPrompt?: string
  readonly messages: readonly AiMessage[]
}

export interface AiStreamChunkEvent {
  readonly requestId: string
  readonly text: string
}

export interface AiStreamDoneEvent {
  readonly requestId: string
  readonly ok: boolean
  readonly error?: string
}

export type AiCliStartMode = 'run' | 'install'

export interface AiCliInfo {
  readonly providerId: AiProviderId
  readonly command: string
  readonly label: string
  readonly installed: boolean
  readonly path: string | null
  readonly installCommand: string
}

export interface AiCliSession {
  readonly sessionId: string
  readonly providerId: AiProviderId
  readonly label: string
  readonly cwd: string
}

export interface AiCliDataEvent {
  readonly sessionId: string
  readonly data: string
}

export interface AiCliExitEvent {
  readonly sessionId: string
  readonly exitCode: number
}

export interface AiCliSavedImage {
  readonly path: string
}

export const AI_INVOKE = {
  listProviders: 'ai:list-providers',
  saveProvider: 'ai:save-provider',
  clearKey: 'ai:clear-key',
  testConnection: 'ai:test-connection',
  fetchModels: 'ai:fetch-models',
  send: 'ai:send',
  abort: 'ai:abort',
  cliList: 'ai:cli-list',
  cliStart: 'ai:cli-start',
  cliWrite: 'ai:cli-write',
  cliResize: 'ai:cli-resize',
  cliClose: 'ai:cli-close',
  cliSaveImage: 'ai:cli-save-image',
} as const

export const AI_EVENT = {
  chunk: 'ai:chunk',
  done: 'ai:done',
  cliData: 'ai:cli-data',
  cliExit: 'ai:cli-exit',
} as const

export const AI_INVOKE_ALLOWLIST = [
  AI_INVOKE.listProviders,
  AI_INVOKE.saveProvider,
  AI_INVOKE.clearKey,
  AI_INVOKE.testConnection,
  AI_INVOKE.fetchModels,
  AI_INVOKE.send,
  AI_INVOKE.abort,
  AI_INVOKE.cliList,
  AI_INVOKE.cliStart,
  AI_INVOKE.cliWrite,
  AI_INVOKE.cliResize,
  AI_INVOKE.cliClose,
  AI_INVOKE.cliSaveImage,
] as const

export interface AiInvokeMap {
  [AI_INVOKE.listProviders]: {
    args: []
    result: OperationResult<readonly AiProviderStatus[]>
  }
  [AI_INVOKE.saveProvider]: {
    args: [input: AiProviderSaveInput]
    result: OperationResult<AiProviderStatus>
  }
  [AI_INVOKE.clearKey]: {
    args: [providerId: AiProviderId]
    result: OperationResult<AiProviderStatus>
  }
  [AI_INVOKE.testConnection]: {
    args: [providerId: AiProviderId]
    result: OperationResult<{ readonly ok: boolean; readonly message: string }>
  }
  [AI_INVOKE.fetchModels]: {
    args: [providerId: AiProviderId]
    result: OperationResult<readonly AiDiscoveredModel[]>
  }
  [AI_INVOKE.send]: {
    args: [request: AiProviderSendRequest]
    result: OperationResult
  }
  [AI_INVOKE.abort]: {
    args: [requestId: string]
    result: OperationResult
  }
  [AI_INVOKE.cliList]: {
    args: []
    result: OperationResult<readonly AiCliInfo[]>
  }
  [AI_INVOKE.cliStart]: {
    args: [providerId: AiProviderId, cols: number, rows: number, mode: AiCliStartMode]
    result: OperationResult<AiCliSession>
  }
  [AI_INVOKE.cliWrite]: {
    args: [sessionId: string, data: string]
    result: OperationResult
  }
  [AI_INVOKE.cliResize]: {
    args: [sessionId: string, cols: number, rows: number]
    result: OperationResult
  }
  [AI_INVOKE.cliClose]: {
    args: [sessionId: string]
    result: OperationResult
  }
  [AI_INVOKE.cliSaveImage]: {
    args: [sessionId: string, dataUrl: string]
    result: OperationResult<AiCliSavedImage>
  }
}

export interface AiEventMap {
  [AI_EVENT.chunk]: { args: [event: AiStreamChunkEvent] }
  [AI_EVENT.done]: { args: [event: AiStreamDoneEvent] }
  [AI_EVENT.cliData]: { args: [event: AiCliDataEvent] }
  [AI_EVENT.cliExit]: { args: [event: AiCliExitEvent] }
}

export interface PlanetoAiApi {
  listProviders(): Promise<OperationResult<readonly AiProviderStatus[]>>
  saveProvider(input: AiProviderSaveInput): Promise<OperationResult<AiProviderStatus>>
  clearKey(providerId: AiProviderId): Promise<OperationResult<AiProviderStatus>>
  testConnection(
    providerId: AiProviderId,
  ): Promise<OperationResult<{ readonly ok: boolean; readonly message: string }>>
  fetchModels(providerId: AiProviderId): Promise<OperationResult<readonly AiDiscoveredModel[]>>
  send(request: AiProviderSendRequest): Promise<OperationResult>
  abort(requestId: string): Promise<OperationResult>
  listClis(): Promise<OperationResult<readonly AiCliInfo[]>>
  startCli(
    providerId: AiProviderId,
    cols: number,
    rows: number,
    mode?: AiCliStartMode,
  ): Promise<OperationResult<AiCliSession>>
  writeCli(sessionId: string, data: string): Promise<OperationResult>
  resizeCli(sessionId: string, cols: number, rows: number): Promise<OperationResult>
  closeCli(sessionId: string): Promise<OperationResult>
  saveCliImage(sessionId: string, dataUrl: string): Promise<OperationResult<AiCliSavedImage>>
  onChunk(listener: (event: AiStreamChunkEvent) => void): Unsubscribe
  onDone(listener: (event: AiStreamDoneEvent) => void): Unsubscribe
  onCliData(listener: (event: AiCliDataEvent) => void): Unsubscribe
  onCliExit(listener: (event: AiCliExitEvent) => void): Unsubscribe
}
