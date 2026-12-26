import type { AccountState, ReleaseBump } from '@shared/account'
import type { OperationResult } from '@shared/types'
import { create } from 'zustand'
import { planeto } from '../services/planeto'

const INITIAL: AccountState = {
  account: null,
  owner: false,
  project: null,
  job: null,
  restarting: false,
  published: null,
  error: null,
}

type Api = NonNullable<typeof planeto.account>

interface AccountStore {
  readonly state: AccountState
  /** Why the last action was not carried out. */
  readonly actionError: string | null
  load(): Promise<void>
  signIn(): Promise<void>
  cancelSignIn(): Promise<void>
  signOut(): Promise<void>
  rebuildAndUpdate(): Promise<void>
  publish(bump: ReleaseBump): Promise<void>
  openReleaseProgress(): Promise<void>
}

let subscribed = false

export const useAccountStore = create<AccountStore>()((set) => {
  const run = async (call: (api: Api) => Promise<OperationResult<AccountState>>): Promise<void> => {
    if (!planeto.account) return
    const result = await call(planeto.account)
    set(
      result.ok
        ? { state: result.value, actionError: null }
        : { actionError: result.error.message },
    )
  }

  return {
    state: INITIAL,
    actionError: null,

    load: async () => {
      if (planeto.account && !subscribed) {
        subscribed = true
        planeto.account.onStateChange((state) => set({ state }))
      }
      await run((api) => api.getState())
    },
    signIn: () => run((api) => api.signIn()),
    cancelSignIn: () => run((api) => api.cancelSignIn()),
    signOut: () => run((api) => api.signOut()),
    rebuildAndUpdate: () => run((api) => api.rebuildAndUpdate()),
    publish: (bump) => run((api) => api.publish(bump)),
    openReleaseProgress: async () => {
      const result = await planeto.account?.openReleaseProgress()
      set({ actionError: result && !result.ok ? result.error.message : null })
    },
  }
})
