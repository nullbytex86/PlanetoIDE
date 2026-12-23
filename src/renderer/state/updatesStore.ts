import type { UpdateState } from '@shared/updates'
import { create } from 'zustand'
import { planeto } from '../services/planeto'

const INITIAL: UpdateState = {
  currentVersion: '0.1.0',
  isSelfProject: false,
  selfUpdateSupported: false,
  githubRepo: '',
  checking: false,
  rebuilding: false,
  pendingRestart: false,
  lastCheckedAt: null,
  error: null,
  notifications: [],
}

interface UpdatesStore {
  readonly state: UpdateState
  readonly loaded: boolean
  load(): Promise<void>
  check(): Promise<void>
  rebuildLocal(): Promise<void>
  relaunch(): Promise<void>
  setRepo(repo: string): Promise<void>
  markAllRead(): Promise<void>
  openRelease(url: string): Promise<void>
}

let subscribed = false

export const useUpdatesStore = create<UpdatesStore>()((set, get) => ({
  state: INITIAL,
  loaded: false,

  load: async () => {
    if (!planeto.updates) return
    const firstLoad = !subscribed
    if (firstLoad) {
      subscribed = true
      planeto.updates.onStateChange((next) => set({ state: next, loaded: true }))
    }
    const res = await planeto.updates.getState()
    if (res.ok) set({ state: res.value, loaded: true })
    // Once per window: look for a newer release without waiting for a click.
    if (firstLoad) await get().check()
  },

  check: async () => {
    if (!planeto.updates) return
    const res = await planeto.updates.check()
    if (res.ok) set({ state: res.value })
  },

  rebuildLocal: async () => {
    if (!planeto.updates) return
    const res = await planeto.updates.rebuildLocal()
    if (res.ok) set({ state: res.value })
  },

  relaunch: async () => {
    await planeto.updates?.relaunch()
  },

  setRepo: async (repo) => {
    if (!planeto.updates) return
    const res = await planeto.updates.setRepo(repo)
    if (res.ok) set({ state: res.value })
  },

  markAllRead: async () => {
    if (!planeto.updates) return
    const res = await planeto.updates.markAllRead()
    if (res.ok) set({ state: res.value })
  },

  openRelease: async (url) => {
    await planeto.updates?.openRelease(url)
  },
}))
