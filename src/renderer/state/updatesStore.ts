import {
  DEFAULT_UPDATE_PREFERENCES,
  type UpdatePreferences,
  type UpdateState,
} from '@shared/updates'
import type { OperationResult } from '@shared/types'
import { create } from 'zustand'
import { planeto } from '../services/planeto'

const INITIAL: UpdateState = {
  currentVersion: '',
  supported: false,
  phase: 'idle',
  release: null,
  progress: null,
  error: null,
  lastCheckedAt: null,
  installOnQuit: false,
  remindAt: null,
  whatsNew: null,
  completed: null,
  preferences: DEFAULT_UPDATE_PREFERENCES,
  history: [],
  developer: null,
}

type Api = NonNullable<typeof planeto.updates>

interface UpdatesStore {
  readonly state: UpdateState
  readonly loaded: boolean
  load(): Promise<void>
  check(): Promise<void>
  download(): Promise<void>
  installNow(): Promise<void>
  installOnQuit(): Promise<void>
  remindLater(): Promise<void>
  setPreferences(patch: Partial<UpdatePreferences>): Promise<void>
  dismissWhatsNew(): Promise<void>
  openReleasePage(): Promise<void>
  openLogs(): Promise<void>
  rebuildLocal(): Promise<void>
  relaunch(): Promise<void>
}

let subscribed = false

export const useUpdatesStore = create<UpdatesStore>()((set) => {
  const run = async (call: (api: Api) => Promise<OperationResult<UpdateState>>): Promise<void> => {
    if (!planeto.updates) return
    const result = await call(planeto.updates)
    if (result.ok) set({ state: result.value, loaded: true })
  }

  return {
    state: INITIAL,
    loaded: false,

    load: async () => {
      if (planeto.updates && !subscribed) {
        subscribed = true
        planeto.updates.onStateChange((state) => set({ state, loaded: true }))
      }
      await run((api) => api.getState())
    },
    check: () => run((api) => api.check()),
    download: () => run((api) => api.download()),
    installNow: () => run((api) => api.installNow()),
    installOnQuit: () => run((api) => api.installOnQuit()),
    remindLater: () => run((api) => api.remindLater()),
    setPreferences: (patch) => run((api) => api.setPreferences(patch)),
    dismissWhatsNew: () => run((api) => api.dismissWhatsNew()),
    openReleasePage: async () => {
      await planeto.updates?.openReleasePage()
    },
    openLogs: async () => {
      await planeto.updates?.openLogs()
    },
    rebuildLocal: () => run((api) => api.rebuildLocal()),
    relaunch: async () => {
      await planeto.updates?.relaunch()
    },
  }
})
