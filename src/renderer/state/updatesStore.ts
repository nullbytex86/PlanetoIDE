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
  manual: false,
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
  /** Why the last action was not carried out. */
  readonly actionError: string | null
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
  const report = (result: OperationResult<unknown> | undefined): void => {
    set({ actionError: result && !result.ok ? result.error.message : null })
  }
  const run = async (call: (api: Api) => Promise<OperationResult<UpdateState>>): Promise<void> => {
    if (!planeto.updates) return
    const result = await call(planeto.updates)
    report(result)
    if (result.ok) set({ state: result.value, loaded: true })
  }

  return {
    state: INITIAL,
    loaded: false,
    actionError: null,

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
      report(await planeto.updates?.openReleasePage())
    },
    openLogs: async () => {
      report(await planeto.updates?.openLogs())
    },
    rebuildLocal: () => run((api) => api.rebuildLocal()),
    relaunch: async () => {
      report(await planeto.updates?.relaunch())
    },
  }
})
