import type {
  ActivityStreamItem,
  AiMessage,
  AiModel,
  AiProvider,
  PromptHistoryEntry,
  ServiceAvailability,
} from '@shared/types'
import { create } from 'zustand'
import { createDemoAiProvider, DEMO_CONTEXT_OPTIONS, type AiContextOption } from '../mocks/ai'
import { planeto } from '../services/planeto'
import { isRecord, parseJson, readStorage, writeStorage } from '../services/storage'
import { useAiProvidersStore } from './aiProvidersStore'
import { tr } from '../i18n/tr'

const HISTORY_STORAGE_KEY = 'planeto.ai.promptHistory'
export const HISTORY_LIMIT = 50
/** Longer prompts are sent in full but saved shortened. */
export const HISTORY_TEXT_LIMIT = 4000

export type AiDecision = 'accepted' | 'rejected'

export interface AiContextChip {
  readonly id: string
  readonly kind: 'component' | 'skill' | 'task' | 'file'
  readonly label: string
  readonly detail?: string
  readonly instructions?: string
}

export interface AiState {
  readonly providerLabel: string
  readonly availability: ServiceAvailability
  readonly models: readonly AiModel[]
  readonly modelsStatus: 'loading' | 'ready' | 'error'
  readonly selectedModelId: string | null

  /** Text in the composer. */
  readonly draft: string
  /** Incremented when something outside the composer wants it focused. */
  readonly focusRequest: number
  /** Newest first. */
  readonly promptHistory: readonly PromptHistoryEntry[]

  readonly contextOptions: readonly AiContextOption[]
  /** Demo: remembered for this session, never sent. */
  readonly selectedContextIds: readonly string[]
  /** Attached components (Project Map), skills or tasks. */
  readonly attachedChips: readonly AiContextChip[]

  /** Cards of the latest run. */
  readonly items: readonly ActivityStreamItem[]
  /** Card-only marks; accepting never changes a file. */
  readonly decisions: Readonly<Record<string, AiDecision>>
  /** Text streamed by the latest run. */
  readonly reply: string
  /** Completed exchanges, sent with the next request. */
  readonly messages: readonly AiMessage[]
  readonly lastPrompt: string | null
  readonly running: boolean
  /** The latest run was stopped by the user. */
  readonly stopped: boolean
  readonly errorMessage: string | null

  loadModels(): Promise<void>
  selectModel(modelId: string): void
  setDraft(text: string): void
  /** Puts a previous prompt into the composer. Does not send it. */
  reusePrompt(text: string): void
  clearHistory(): void
  toggleContext(id: string): void
  attachChip(chip: AiContextChip, focusComposer?: boolean): void
  removeChip(id: string): void
  clearChips(): void
  /** Ignored while running, when the text is blank or when no model is selected. */
  send(text: string): Promise<void>
  retry(): Promise<void>
  stop(): void
  accept(id: string): void
  reject(id: string): void
}

function parseHistory(raw: string | null): readonly PromptHistoryEntry[] {
  const data = parseJson(raw)
  if (!Array.isArray(data)) return []
  const entries: PromptHistoryEntry[] = []
  for (const value of data as unknown[]) {
    if (!isRecord(value)) continue
    const { id, text, timestamp } = value
    if (typeof id !== 'string' || typeof text !== 'string' || typeof timestamp !== 'number')
      continue
    // Rejects numbers no `Date` can hold, which would throw when formatted.
    if (Number.isNaN(new Date(timestamp).getTime())) continue
    entries.push({ id, text: text.slice(0, HISTORY_TEXT_LIMIT), timestamp })
  }
  return entries.slice(0, HISTORY_LIMIT)
}

function upsert(
  items: readonly ActivityStreamItem[],
  item: ActivityStreamItem,
): readonly ActivityStreamItem[] {
  return items.some((existing) => existing.id === item.id)
    ? items.map((existing) => (existing.id === item.id ? item : existing))
    : [...items, item]
}

function settle(items: readonly ActivityStreamItem[]): readonly ActivityStreamItem[] {
  return items.map((item) =>
    item.status === 'pending' || item.status === 'active' ? { ...item, status: 'failed' } : item,
  )
}

/** A provider is swapped here; the UI only reads the store. */
export function createAiStore(provider: AiProvider) {
  let controller: AbortController | null = null
  let sequence = 0

  const store = create<AiState>()((set, get) => {
    const decide = (id: string, decision: AiDecision) => {
      const { items, decisions } = get()
      const item = items.find((candidate) => candidate.id === id)
      if (item?.kind !== 'edit' || item.status !== 'done' || decisions[id]) return
      set({ decisions: { ...decisions, [id]: decision } })
    }

    const fail = (message: string) => {
      controller = null
      set(({ items }) => ({ running: false, errorMessage: message, items: settle(items) }))
    }

    return {
      providerLabel: provider.label,
      availability: provider.availability,
      models: [],
      modelsStatus: 'loading',
      selectedModelId: null,
      draft: '',
      focusRequest: 0,
      promptHistory: parseHistory(readStorage(HISTORY_STORAGE_KEY)),
      contextOptions: DEMO_CONTEXT_OPTIONS,
      selectedContextIds: [],
      attachedChips: [],
      items: [],
      decisions: {},
      reply: '',
      messages: [],
      lastPrompt: null,
      running: false,
      stopped: false,
      errorMessage: null,

      loadModels: async () => {
        set({ modelsStatus: 'loading' })
        try {
          const result = await provider.listModels()
          if (!result.ok) {
            set({ modelsStatus: 'error', errorMessage: result.error.message })
            return
          }
          const { selectedModelId } = get()
          const kept = result.value.some((model) => model.id === selectedModelId)
          set({
            models: result.value,
            modelsStatus: 'ready',
            selectedModelId: kept ? selectedModelId : (result.value[0]?.id ?? null),
          })
        } catch {
          set({ modelsStatus: 'error', errorMessage: tr('Could not load the model list.') })
        }
      },

      selectModel: (modelId) => {
        if (get().models.some((model) => model.id === modelId)) set({ selectedModelId: modelId })
      },
      setDraft: (draft) => set({ draft }),
      reusePrompt: (draft) =>
        set(({ focusRequest }) => ({
          draft,
          focusRequest: focusRequest + 1,
        })),
      clearHistory: () => set({ promptHistory: [] }),
      toggleContext: (id) =>
        set(({ selectedContextIds }) => ({
          selectedContextIds: selectedContextIds.includes(id)
            ? selectedContextIds.filter((selected) => selected !== id)
            : [...selectedContextIds, id],
        })),
      attachChip: (chip, focusComposer = false) =>
        set(({ attachedChips, focusRequest }) => ({
          attachedChips: attachedChips.some((c) => c.id === chip.id)
            ? attachedChips
            : [...attachedChips, chip],
          focusRequest: focusComposer ? focusRequest + 1 : focusRequest,
        })),
      removeChip: (id) =>
        set(({ attachedChips }) => ({
          attachedChips: attachedChips.filter((c) => c.id !== id),
        })),
      clearChips: () => set({ attachedChips: [] }),

      send: async (raw) => {
        const text = raw.trim()
        const { running, selectedModelId, availability, messages, promptHistory } = get()
        if (!text || running || selectedModelId === null) return
        if (availability.state === 'unavailable') return

        const current = new AbortController()
        controller = current
        sequence += 1
        const timestamp = Date.now()
        const prompt: AiMessage = { role: 'user', content: text }
        const saved = text.slice(0, HISTORY_TEXT_LIMIT)
        const entry = { id: `prompt-${timestamp}-${sequence}`, text: saved, timestamp }

        set(({ draft }) => ({
          running: true,
          stopped: false,
          errorMessage: null,
          items: [],
          decisions: {},
          reply: '',
          lastPrompt: text,
          // A retry must not wipe something newer the user has typed.
          draft: draft.trim() === text ? '' : draft,
          promptHistory:
            promptHistory[0]?.text === saved
              ? promptHistory
              : [entry, ...promptHistory].slice(0, HISTORY_LIMIT),
        }))

        const stale = () => controller !== current || current.signal.aborted
        const liveState = useAiProvidersStore.getState()
        const liveProvider = liveState.activeProvider
        const liveModel = liveState.selectedLiveModel
        if (liveProvider !== 'demo' && liveModel && planeto.ai) {
          const requestId = `req-${timestamp}-${sequence}`
          const chips = get().attachedChips
          const systemPrompt =
            chips.length > 0
              ? chips
                  .map(
                    (c) =>
                      `[${c.kind.toUpperCase()}: ${c.label}]${c.detail ? ` (${c.detail})` : ''}${c.instructions ? `\n${c.instructions}` : ''}`,
                  )
                  .join('\n\n')
              : undefined
          const unsubChunk = planeto.ai.onChunk((ev) => {
            if (ev.requestId !== requestId || stale()) return
            set(({ reply }) => ({ reply: reply + ev.text }))
          })
          const unsubDone = planeto.ai.onDone((ev) => {
            if (ev.requestId !== requestId) return
            unsubChunk()
            unsubDone()
            if (stale()) return
            if (ev.ok) {
              controller = null
              set(({ reply }) => ({
                running: false,
                messages: [...messages, prompt, { role: 'assistant', content: reply }],
              }))
            } else {
              fail(ev.error ?? tr('The AI provider returned an error.'))
            }
          })
          current.signal.addEventListener(
            'abort',
            () => {
              unsubChunk()
              unsubDone()
              void planeto.ai?.abort(requestId)
            },
            { once: true },
          )
          const started = await planeto.ai.send({
            requestId,
            providerId: liveProvider,
            modelId: liveModel,
            mode: liveState.workMode,
            ...(systemPrompt ? { systemPrompt } : {}),
            messages: [...messages, prompt],
          })
          if (!started.ok) {
            unsubChunk()
            unsubDone()
            if (!stale()) fail(started.error.message)
          }
          return
        }

        try {
          const request = { modelId: selectedModelId, messages: [...messages, prompt] }
          for await (const event of provider.stream(request, current.signal)) {
            if (stale()) return
            switch (event.type) {
              case 'activity':
                set(({ items }) => ({ items: upsert(items, event.item) }))
                break
              case 'text':
                set(({ reply }) => ({ reply: reply + event.text }))
                break
              case 'error':
                fail(event.error.message)
                return
              case 'done':
                controller = null
                set(({ reply }) => ({
                  running: false,
                  messages: [...messages, prompt, { role: 'assistant', content: reply }],
                }))
                return
            }
          }
          if (!stale()) fail(tr('The response ended unexpectedly.'))
        } catch {
          if (!stale()) fail(tr('The AI provider stopped unexpectedly.'))
        }
      },

      retry: async () => {
        const { lastPrompt, send, loadModels, modelsStatus } = get()
        if (modelsStatus === 'error') {
          set({ errorMessage: null })
          await loadModels()
        }
        if (lastPrompt !== null) await send(lastPrompt)
      },

      stop: () => {
        if (!controller) return
        controller.abort()
        controller = null
        set(({ items }) => ({ running: false, stopped: true, items: settle(items) }))
      },

      accept: (id) => decide(id, 'accepted'),
      reject: (id) => decide(id, 'rejected'),
    }
  })

  store.subscribe((state, previous) => {
    if (state.promptHistory !== previous.promptHistory) {
      writeStorage(HISTORY_STORAGE_KEY, JSON.stringify(state.promptHistory))
    }
  })
  void store.getState().loadModels()

  return store
}

export const useAiStore = createAiStore(createDemoAiProvider())
