import { normalizeTweak } from '@shared/preview-protocol'
import {
  DEFAULT_TWEAKS,
  VIEWPORT_PRESETS,
  type PreviewState,
  type PreviewStatus,
  type TweakId,
  type ViewportPresetId,
} from '@shared/types'
import { create } from 'zustand'

/** Number of frame rate samples kept for the chart, about one minute. */
export const FPS_HISTORY_LIMIT = 60

export interface PreviewStore extends PreviewState {
  /** Measured samples of the current instance, oldest first. Never filled in or interpolated. */
  readonly fpsHistory: readonly number[]
  /** What the user asked for. `status` reports what the preview is actually doing. */
  readonly paused: boolean
  /** The preview should be running but went silent. Cleared as soon as it reports again. */
  readonly unresponsive: boolean

  setTweak(id: TweakId, value: number): void
  resetTweaks(): void
  setViewport(id: ViewportPresetId): void
  setPaused(paused: boolean): void
  /** Starts a new preview instance: the iframe is remounted. */
  reload(): void

  // The actions below are for `features/preview` only. Reports of another instance are ignored.

  /** The iframe is gone: its instance is retired and nothing it reported stays valid. */
  detach(): void
  reportState(instanceId: string, status: Extract<PreviewStatus, 'running' | 'paused'>): void
  /** `null` discards a sample that is no longer current. */
  reportFps(instanceId: string, fps: number | null): void
  /** Only the first error of an instance is kept. */
  reportError(instanceId: string, message: string): void
  reportUnresponsive(instanceId: string, unresponsive: boolean): void
}

const blank = {
  status: 'loading',
  fps: null,
  fpsHistory: [] as readonly number[],
  errorMessage: null,
  unresponsive: false,
} as const

export const usePreviewStore = create<PreviewStore>()((set) => ({
  instanceId: crypto.randomUUID(),
  ...blank,
  tweaks: DEFAULT_TWEAKS,
  viewport: 'responsive',
  paused: false,

  setTweak: (id, value) =>
    set((state) => {
      const next = normalizeTweak(id, value)
      return state.tweaks[id] === next ? state : { tweaks: { ...state.tweaks, [id]: next } }
    }),
  resetTweaks: () => set({ tweaks: DEFAULT_TWEAKS }),
  setViewport: (viewport) => set(Object.hasOwn(VIEWPORT_PRESETS, viewport) ? { viewport } : {}),
  setPaused: (paused) => set(paused ? { paused, fps: null, unresponsive: false } : { paused }),
  reload: () => set({ ...blank, instanceId: crypto.randomUUID() }),

  detach: () => set({ ...blank, instanceId: crypto.randomUUID() }),
  reportState: (instanceId, status) =>
    set((state) => {
      // A failed preview stopped rendering; only a reload brings it back.
      if (state.instanceId !== instanceId || state.status === 'error') return state
      return status === 'running' ? { status, unresponsive: false } : { status, fps: null }
    }),
  reportFps: (instanceId, fps) =>
    set((state) => {
      if (state.instanceId !== instanceId) return state
      if (fps === null) return { fps }
      if (state.status !== 'running' || state.paused) return state
      const fpsHistory = [...state.fpsHistory, fps].slice(-FPS_HISTORY_LIMIT)
      return { fps, fpsHistory, unresponsive: false }
    }),
  reportError: (instanceId, message) =>
    set((state) =>
      state.instanceId === instanceId && state.status !== 'error'
        ? { status: 'error', fps: null, errorMessage: message, unresponsive: false }
        : state,
    ),
  reportUnresponsive: (instanceId, unresponsive) =>
    set((state) => {
      if (state.instanceId !== instanceId || state.unresponsive === unresponsive) return state
      if (!unresponsive) return { unresponsive }
      return state.status === 'error' || state.paused ? state : { unresponsive, fps: null }
    }),
}))
