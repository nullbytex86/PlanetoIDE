import type { AiDiscoveredModel, AiProviderId, AiProviderStatus, AiWorkMode } from '@shared/ai'
import { create } from 'zustand'
import { planeto } from '../services/planeto'

export type ActiveAiProvider = 'demo' | AiProviderId

interface AiProvidersState {
  readonly providers: readonly AiProviderStatus[]
  readonly activeProvider: ActiveAiProvider
  readonly modelsByProvider: Readonly<Partial<Record<AiProviderId, readonly AiDiscoveredModel[]>>>
  readonly selectedLiveModel: string | null
  readonly workMode: AiWorkMode
  readonly loading: boolean
  readonly testResults: Readonly<Partial<Record<AiProviderId, { ok: boolean; message: string }>>>

  loadProviders(): Promise<void>
  setActiveProvider(id: ActiveAiProvider): void
  setSelectedLiveModel(modelId: string | null): void
  setWorkMode(mode: AiWorkMode): void
  saveProvider(
    id: AiProviderId,
    patch: { apiKey?: string; baseUrl?: string; defaultModel?: string },
  ): Promise<void>
  clearKey(id: AiProviderId): Promise<void>
  testConnection(id: AiProviderId): Promise<void>
  fetchModels(id: AiProviderId): Promise<void>
}

export const useAiProvidersStore = create<AiProvidersState>()((set, get) => ({
  providers: [],
  activeProvider: 'demo',
  modelsByProvider: {},
  selectedLiveModel: null,
  workMode: 'ask',
  loading: false,
  testResults: {},

  loadProviders: async () => {
    if (!planeto.ai) return
    set({ loading: true })
    const res = await planeto.ai.listProviders()
    if (res.ok) set({ providers: res.value, loading: false })
    else set({ loading: false })
  },

  setActiveProvider: (activeProvider) => {
    if (activeProvider === 'demo') {
      set({ activeProvider, selectedLiveModel: null })
      return
    }
    const status = get().providers.find((p) => p.id === activeProvider)
    const models = get().modelsByProvider[activeProvider] ?? []
    set({
      activeProvider,
      selectedLiveModel: status?.defaultModel || models[0]?.id || null,
    })
  },

  setSelectedLiveModel: (selectedLiveModel) => set({ selectedLiveModel }),
  setWorkMode: (workMode) => set({ workMode }),

  saveProvider: async (id, patch) => {
    if (!planeto.ai) return
    const res = await planeto.ai.saveProvider({ id, ...patch })
    if (res.ok) {
      set(({ providers }) => ({
        providers: providers.map((p) => (p.id === id ? res.value : p)),
      }))
    }
  },

  clearKey: async (id) => {
    if (!planeto.ai) return
    const res = await planeto.ai.clearKey(id)
    if (res.ok) {
      set(({ providers, activeProvider }) => ({
        providers: providers.map((p) => (p.id === id ? res.value : p)),
        activeProvider: activeProvider === id && !res.value.connected ? 'demo' : activeProvider,
      }))
    }
  },

  testConnection: async (id) => {
    if (!planeto.ai) return
    const res = await planeto.ai.testConnection(id)
    if (res.ok) {
      set(({ testResults }) => ({ testResults: { ...testResults, [id]: res.value } }))
      if (res.value.ok) void get().fetchModels(id)
    }
  },

  fetchModels: async (id) => {
    if (!planeto.ai) return
    const res = await planeto.ai.fetchModels(id)
    if (res.ok) {
      set(({ modelsByProvider, activeProvider, selectedLiveModel }) => ({
        modelsByProvider: { ...modelsByProvider, [id]: res.value },
        selectedLiveModel:
          activeProvider === id && !selectedLiveModel
            ? (res.value[0]?.id ?? null)
            : selectedLiveModel,
      }))
    }
  },
}))
