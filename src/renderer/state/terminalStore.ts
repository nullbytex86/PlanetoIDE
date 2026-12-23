/**
 * Live terminal sessions of the open folder. Main events are dispatched from here to the emulator of
 * each session (its `sink`); the emulators themselves belong to the terminal feature.
 */
import {
  TERMINAL_LIMITS,
  type PlanetoTerminalApi,
  type TerminalProfile,
  type TerminalProfileId,
} from '@shared/terminal'
import type { TerminalSize } from '@shared/types'
import { create } from 'zustand'
import { planeto } from '../services/planeto'
import { useWorkspaceStore } from './workspaceStore'
import { tr } from '../i18n/tr'

export interface TerminalTab {
  readonly id: string
  readonly title: string
  /** `null` while the shell runs. */
  readonly exitCode: number | null
}

export interface TerminalSink {
  /** `done` is called once the emulator has processed the data. */
  write(data: string, done: () => void): void
}

export interface TerminalStore {
  /** The live folder, or `null` (demo, no folder). */
  readonly workspaceId: string | null
  readonly profiles: readonly TerminalProfile[]
  readonly tabs: readonly TerminalTab[]
  readonly activeId: string | null
  readonly errorMessage: string | null
  readonly isCreating: boolean
  /** Lists the profiles, once per folder. Starts no shell. */
  start(): Promise<void>
  /**
   * Starts a shell: only for an explicit user action, because a shell (its prompt, its profile) may
   * run what the folder configures. Without a profile: the default one. Returns the new session id,
   * or `null` if none was opened.
   */
  createSession(profileId?: TerminalProfileId): Promise<string | null>
  closeSession(id: string): void
  selectSession(id: string): void
  /** Connects the emulator of a session; output starts to flow. Returns the disconnect. */
  attach(id: string, sink: TerminalSink): () => void
  write(id: string, data: string): void
  resize(id: string, size: TerminalSize): void
}

/** The size a shell starts with, before its emulator has been measured. */
const INITIAL_SIZE: TerminalSize = { cols: 80, rows: 24 }

/** Splits a long input into `write` calls, never inside a surrogate pair. */
export function splitInput(data: string, limit: number = TERMINAL_LIMITS.writeChars): string[] {
  const chunks: string[] = []
  let start = 0
  while (start < data.length) {
    let end = Math.min(start + limit, data.length)
    const last = data.charCodeAt(end - 1)
    if (end < data.length && last >= 0xd800 && last <= 0xdbff) end -= 1
    chunks.push(data.slice(start, end))
    start = end
  }
  return chunks
}

const sinks = new Map<string, TerminalSink>()
let subscribed: PlanetoTerminalApi | undefined
let started = false
/** Changes with the folder, so that late answers are dropped. */
let generation = 0

const liveWorkspaceId = (): string | null => {
  const project = useWorkspaceStore.getState().project
  return project?.source === 'live' ? project.id : null
}

export const useTerminalStore = create<TerminalStore>()((set, get) => {
  const receiveData = (workspaceId: string, sessionId: string, data: string): void => {
    const api = planeto.terminal
    if (!api || workspaceId !== get().workspaceId) return
    sinks.get(sessionId)?.write(data, () => {
      // A session that has ended or been closed meanwhile answers `NOT_FOUND`, which is fine.
      if (get().workspaceId === workspaceId) {
        void api.acknowledge(workspaceId, sessionId, data.length)
      }
    })
  }

  const receiveExit = (workspaceId: string, sessionId: string, exitCode: number): void => {
    if (workspaceId !== get().workspaceId) return
    if (!get().tabs.some((tab) => tab.id === sessionId)) return
    sinks
      .get(sessionId)
      ?.write(tr('\r\n[Process exited with code {0}]\r\n', exitCode), () => undefined)
    set((state) => ({
      tabs: state.tabs.map((tab) => (tab.id === sessionId ? { ...tab, exitCode } : tab)),
    }))
  }

  const connect = (api: PlanetoTerminalApi): void => {
    if (subscribed === api) return
    subscribed = api
    api.onData((event) => receiveData(event.workspaceId, event.sessionId, event.data))
    api.onExit((event) => receiveExit(event.workspaceId, event.sessionId, event.exitCode))
  }

  const running = (id: string): boolean =>
    get().tabs.some((tab) => tab.id === id && tab.exitCode === null)

  return {
    workspaceId: liveWorkspaceId(),
    profiles: [],
    tabs: [],
    activeId: null,
    errorMessage: null,
    isCreating: false,

    start: async () => {
      const api = planeto.terminal
      const { workspaceId } = get()
      if (!api || workspaceId === null || started) return
      started = true
      connect(api)
      const current = generation
      const result = await api.listProfiles(workspaceId)
      if (current !== generation) return
      if (!result.ok) {
        // Showing the panel again tries again.
        started = false
        set({ errorMessage: result.error.message })
        return
      }
      set({ profiles: result.value, errorMessage: null })
    },

    createSession: async (profileId) => {
      const api = planeto.terminal
      const { workspaceId, profiles, isCreating } = get()
      const id = profileId ?? profiles.find((profile) => profile.isDefault)?.id
      if (!api || workspaceId === null || isCreating) return null
      if (id === undefined) {
        set({ errorMessage: tr('No shell was found on this computer.') })
        return null
      }
      connect(api)
      const current = generation
      set({ isCreating: true, errorMessage: null })
      const result = await api.create(workspaceId, id, INITIAL_SIZE)
      if (current !== generation) return null
      if (!result.ok) {
        set({ isCreating: false, errorMessage: result.error.message })
        return null
      }
      set((state) => ({
        isCreating: false,
        tabs: [...state.tabs, { ...result.value, exitCode: null }],
        activeId: result.value.id,
      }))
      return result.value.id
    },

    closeSession: (id) => {
      const api = planeto.terminal
      const { workspaceId, tabs, activeId } = get()
      const index = tabs.findIndex((tab) => tab.id === id)
      if (index < 0) return
      if (api && workspaceId !== null && running(id)) void api.close(workspaceId, id)
      const remaining = tabs.filter((tab) => tab.id !== id)
      sinks.delete(id)
      set({
        tabs: remaining,
        errorMessage: null,
        activeId:
          activeId === id ? ((remaining[index] ?? remaining[index - 1])?.id ?? null) : activeId,
      })
    },

    selectSession: (id) => set({ activeId: id }),

    attach: (id, sink) => {
      const api = planeto.terminal
      const { workspaceId } = get()
      sinks.set(id, sink)
      if (api && workspaceId !== null) void api.acknowledge(workspaceId, id, 0)
      return () => {
        if (sinks.get(id) === sink) sinks.delete(id)
      }
    },

    write: (id, data) => {
      const api = planeto.terminal
      const { workspaceId } = get()
      if (!api || workspaceId === null || !running(id)) return
      // Requests of one channel arrive in the order they were sent.
      for (const chunk of splitInput(data)) void api.write(workspaceId, id, chunk)
    },

    resize: (id, size) => {
      const api = planeto.terminal
      const { workspaceId } = get()
      if (!api || workspaceId === null || !running(id)) return
      void api.resize(workspaceId, id, size)
    },
  }
})

// Main kills the shells of a folder that is closed and sends nothing more about them.
useWorkspaceStore.subscribe(() => {
  const workspaceId = liveWorkspaceId()
  if (workspaceId === useTerminalStore.getState().workspaceId) return
  generation += 1
  started = false
  sinks.clear()
  useTerminalStore.setState({
    workspaceId,
    profiles: [],
    tabs: [],
    activeId: null,
    errorMessage: null,
    isCreating: false,
  })
})
