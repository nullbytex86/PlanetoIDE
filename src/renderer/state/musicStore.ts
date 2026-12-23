import type { LocalAudioTrack, MusicPlatformId } from '@shared/music'
import { create } from 'zustand'
import { planeto } from '../services/planeto'
import { tr } from '../i18n/tr'

interface MusicState {
  readonly open: boolean
  readonly compact: boolean
  readonly tracks: readonly LocalAudioTrack[]
  readonly activeIndex: number
  readonly playing: boolean
  readonly volume: number
  /** Position and length of the local track, in seconds. */
  readonly currentTime: number
  readonly duration: number
  readonly repeat: boolean
  readonly errorMessage: string | null

  toggleOpen(): void
  setOpen(open: boolean): void
  toggleCompact(): void
  setPlaying(playing: boolean): void
  setVolume(volume: number): void
  toggleRepeat(): void
  seekLocal(seconds: number): void
  selectTrack(index: number): void
  nextTrack(): void
  prevTrack(): void
  addLocalFiles(): Promise<void>
  openPlatform(platform: MusicPlatformId): Promise<void>
}

let audioElement: HTMLAudioElement | null = null

/** Called by `LocalAudio`, the owner of the element. */
export function registerAudio(element: HTMLAudioElement | null): void {
  audioElement = element
}

export const useMusicStore = create<MusicState>()((set, get) => ({
  open: false,
  compact: false,
  tracks: [],
  activeIndex: 0,
  playing: false,
  volume: 0.7,
  currentTime: 0,
  duration: 0,
  repeat: false,
  errorMessage: null,

  toggleOpen: () => set(({ open }) => ({ open: !open })),
  setOpen: (open) => set({ open }),
  toggleCompact: () => set(({ compact }) => ({ compact: !compact })),
  setPlaying: (playing) => set({ playing }),
  setVolume: (volume) => set({ volume: Math.max(0, Math.min(1, volume)) }),
  toggleRepeat: () => set(({ repeat }) => ({ repeat: !repeat })),
  seekLocal: (seconds) => {
    if (audioElement) audioElement.currentTime = seconds
    set({ currentTime: seconds })
  },
  selectTrack: (index) => set({ activeIndex: index, playing: true }),

  nextTrack: () => {
    const { tracks, activeIndex } = get()
    if (tracks.length === 0) return
    set({ activeIndex: (activeIndex + 1) % tracks.length, playing: true })
  },

  prevTrack: () => {
    const { tracks, activeIndex } = get()
    if (tracks.length === 0) return
    set({ activeIndex: (activeIndex - 1 + tracks.length) % tracks.length, playing: true })
  },

  addLocalFiles: async () => {
    if (!planeto.music) {
      set({ errorMessage: tr('Local file picker requires the desktop app.') })
      return
    }
    set({ errorMessage: null })
    const res = await planeto.music.pickFiles()
    if (res.ok && res.value.length > 0) {
      set(({ tracks }) => ({
        tracks: [...tracks, ...res.value],
        activeIndex: tracks.length === 0 ? 0 : get().activeIndex,
      }))
    } else if (!res.ok && res.error.code !== 'CANCELLED') {
      set({ errorMessage: res.error.message })
    }
  },

  openPlatform: async (platform) => {
    if (!planeto.music) {
      set({ errorMessage: tr('External platform launcher requires the desktop app.') })
      return
    }
    const res = await planeto.music.openPlatform(platform)
    if (!res.ok) set({ errorMessage: res.error.message })
  },
}))
