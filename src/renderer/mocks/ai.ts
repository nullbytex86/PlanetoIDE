/**
 * Demo AI provider. Everything here is canned: nothing is sent anywhere, no file is read and no
 * file is changed. Replaced by real providers in PHASE 5 behind the same `AiProvider` interface.
 */
import type {
  ActivityStreamItem,
  AiModel,
  AiProvider,
  AiRequest,
  AiStreamEvent,
} from '@shared/types'

export const DEMO_AI_MODELS: readonly AiModel[] = [
  { id: 'demo-flow', label: 'Demo Flow' },
  { id: 'demo-deep', label: 'Demo Deep' },
]

/** Context the user can tick in the composer. In Demo mode the selection is never sent. */
export interface AiContextOption {
  readonly id: string
  readonly label: string
}

export const DEMO_CONTEXT_OPTIONS: readonly AiContextOption[] = [
  { id: 'active-file', label: 'Active file' },
  { id: 'project-tree', label: 'Project tree' },
  { id: 'terminal-output', label: 'Terminal output' },
]

type DemoStep = Pick<ActivityStreamItem, 'kind' | 'title' | 'body'>

const DEMO_STEPS: readonly DemoStep[] = [
  {
    kind: 'plan',
    title: 'Plan (sample)',
    body: 'Outline orbit math, then particles, then a glow pass.',
  },
  {
    kind: 'tool',
    title: 'Analyzed files (sample)',
    body: 'main.js, styles.css. Example names only: no file was read.',
  },
  {
    kind: 'edit',
    title: 'Proposed change (sample)',
    body: 'Soften particle damping in main.js. Example only.',
  },
  {
    kind: 'result',
    title: 'Demo finished',
    body: 'Canned content. No AI model was contacted.',
  },
]

const DEMO_REPLY: readonly string[] = [
  'This is a canned Demo reply. ',
  'No AI provider is connected, ',
  'so your prompt was not analyzed.',
]

/** Resolves `false` as soon as the signal aborts. */
function wait(ms: number, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve(false)
      return
    }
    const onAbort = () => {
      clearTimeout(timer)
      resolve(false)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve(true)
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

export interface DemoAiProviderOptions {
  /** Pause between events. */
  readonly stepMs?: number
}

export function createDemoAiProvider({ stepMs = 600 }: DemoAiProviderOptions = {}): AiProvider {
  let runs = 0

  async function* stream(request: AiRequest, signal: AbortSignal): AsyncIterable<AiStreamEvent> {
    if (signal.aborted) return
    if (!DEMO_AI_MODELS.some((model) => model.id === request.modelId)) {
      yield { type: 'error', error: { code: 'INVALID_ARGUMENT', message: 'Unknown demo model.' } }
      return
    }

    runs += 1
    const startedAt = Date.now()
    const items: ActivityStreamItem[] = DEMO_STEPS.map((step, index) => ({
      ...step,
      id: `demo-${runs}-${index}`,
      status: 'pending',
      timestamp: startedAt,
      source: 'demo',
    }))

    // The whole plan first, so the UI can show progress.
    for (const item of items) yield { type: 'activity', item }

    for (const item of items) {
      if (signal.aborted) return
      yield { type: 'activity', item: { ...item, status: 'active' } }
      if (!(await wait(stepMs, signal))) return
      yield { type: 'activity', item: { ...item, status: 'done' } }
    }

    for (const text of DEMO_REPLY) {
      if (!(await wait(stepMs / 4, signal))) return
      yield { type: 'text', text }
    }
    if (!signal.aborted) yield { type: 'done' }
  }

  return {
    id: 'planeto-demo',
    label: 'Planeto AI',
    availability: {
      state: 'demo',
      reason: 'No AI provider is connected. Replies are canned demo content.',
    },
    listModels: () => Promise.resolve({ ok: true, value: DEMO_AI_MODELS }),
    stream,
  }
}
