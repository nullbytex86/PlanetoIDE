/**
 * The open folder as an Xcode project (macOS only): the chosen simulator and scheme, the state of
 * the build, and building again after a save.
 */
import type { XcodeProject, XcodeState } from '@shared/xcode'
import { create } from 'zustand'
import { planeto } from '../services/planeto'
import { useWorkspaceStore } from './workspaceStore'

/** One save often touches several files; they end in a single build. */
const REBUILD_DELAY_MS = 800
const SOURCES =
  /\.(swift|m|mm|h|c|cpp|metal|plist|storyboard|xib|xcstrings|strings|json|png|jpg|pdf|svg|entitlements|xcconfig|pbxproj)$/i
const CONTAINER = /\.(xcodeproj|xcworkspace)$/

interface XcodeStore {
  /** `null` until a folder with an Xcode project is found. */
  readonly project: XcodeProject | null
  readonly state: XcodeState | null
  readonly simulator: string | null
  /** `null`: the one main prefers. */
  readonly scheme: string | null
  readonly rebuildOnSave: boolean
  /** Whether an app was started, so there is a screen to show, also during the next build. */
  readonly hasScreen: boolean
  readonly error: string | null
  detect(): Promise<void>
  chooseSimulator(udid: string): void
  chooseScheme(scheme: string): void
  setRebuildOnSave(enabled: boolean): void
  /** The first build of a folder asks in a native dialog. */
  run(): Promise<void>
  stop(): Promise<void>
  report(error: string | null): void
}

const liveId = (): string | null => {
  const project = useWorkspaceStore.getState().project
  return project?.source === 'live' ? project.id : null
}

const CLOSED = {
  project: null,
  state: null,
  simulator: null,
  scheme: null,
  hasScreen: false,
  error: null,
} as const

export const isXcodeBusy = (state: XcodeState | null): boolean =>
  state?.phase === 'preparing' || state?.phase === 'building' || state?.phase === 'starting'

export const useXcodeStore = create<XcodeStore>()((set, get) => ({
  ...CLOSED,
  rebuildOnSave: true,

  detect: async () => {
    const id = liveId()
    if (id === null || planeto.xcode === undefined) return
    const result = await planeto.xcode.inspect(id)
    // Another folder may have been opened meanwhile.
    if (liveId() !== id || !result.ok) return
    if (result.value.container === null) return set({ project: null })
    const { simulators } = result.value
    const known = simulators.some(({ udid }) => udid === get().simulator)
    set({
      project: result.value,
      simulator: known ? get().simulator : (simulators[0]?.udid ?? null),
    })
  },

  chooseSimulator: (simulator) => set({ simulator }),
  chooseScheme: (scheme) => set({ scheme }),
  setRebuildOnSave: (rebuildOnSave) => set({ rebuildOnSave }),

  run: async () => {
    const id = liveId()
    const { simulator, scheme } = get()
    if (id === null || simulator === null || planeto.xcode === undefined) return
    set({ error: null })
    const result = await planeto.xcode.run(id, simulator, scheme)
    if (liveId() !== id || result.ok || result.error.code === 'CANCELLED') return
    // A failed build is a part of the state; anything before it is only in the answer.
    if (get().state?.phase !== 'failed') set({ error: result.error.message })
  },

  stop: async () => {
    const id = liveId()
    if (id === null || planeto.xcode === undefined) return
    clearTimeout(rebuildTimer)
    const result = await planeto.xcode.stop(id)
    if (!result.ok && result.error.code !== 'CANCELLED') set({ error: result.error.message })
  },

  report: (error) => set({ error }),
}))

let detectedFor: string | null = null
let detectTimer: ReturnType<typeof setTimeout> | undefined
let rebuildTimer: ReturnType<typeof setTimeout> | undefined

if (planeto.xcode !== undefined) {
  useWorkspaceStore.subscribe(() => {
    const id = liveId()
    if (id === detectedFor) return
    detectedFor = id
    clearTimeout(rebuildTimer)
    useXcodeStore.setState(CLOSED)
    void useXcodeStore.getState().detect()
  })

  planeto.xcode.onStateChange((state) => {
    if (state.workspaceId !== liveId()) return
    const hasScreen =
      state.phase === 'running' || (state.phase !== 'idle' && useXcodeStore.getState().hasScreen)
    useXcodeStore.setState({ state, hasScreen })
  })

  planeto.workspace.onChange((change) => {
    const { project, state, rebuildOnSave, detect } = useXcodeStore.getState()
    const paths = change.type === 'changed' ? change.paths : null
    if (paths === null ? project === null : paths.some((path) => CONTAINER.test(path))) {
      clearTimeout(detectTimer)
      detectTimer = setTimeout(() => void detect(), 300)
    }
    // Only an app the user started is built again; a build in progress starts over.
    if (!rebuildOnSave || state === null || state.phase === 'idle') return
    if (paths !== null && !paths.some((path) => SOURCES.test(path))) return
    clearTimeout(rebuildTimer)
    rebuildTimer = setTimeout(() => void useXcodeStore.getState().run(), REBUILD_DELAY_MS)
  })
}
