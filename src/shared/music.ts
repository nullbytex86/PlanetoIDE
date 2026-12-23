import type { OperationResult } from './types'

export const MUSIC_PLATFORMS = [
  'spotify',
  'larpify',
  'youtube-music',
  'apple-music',
  'soundcloud',
] as const

export type MusicPlatformId = (typeof MUSIC_PLATFORMS)[number]

export const MEDIA_COMMANDS = ['play-pause', 'next', 'previous'] as const
export type MediaCommand = (typeof MEDIA_COMMANDS)[number]

export interface NowPlayingInfo {
  readonly running: boolean
  readonly playing: boolean
  readonly title: string | null
  readonly artist: string | null
  readonly source: 'spotify' | 'none'
  readonly artworkUrl?: string | null
  readonly positionSec?: number | null
  readonly durationSec?: number | null
}

export interface SyncedLyricLine {
  readonly timeSec: number
  readonly text: string
}

export interface TrackLyrics {
  readonly synced: readonly SyncedLyricLine[]
  readonly plain: string | null
}

export interface LocalAudioTrack {
  readonly id: string
  readonly title: string
  readonly mime: string
  readonly dataUrl: string
}

export const MUSIC_INVOKE = {
  pickFiles: 'music:pick-files',
  openPlatform: 'music:open-platform',
  mediaCommand: 'music:media-command',
  getNowPlaying: 'music:get-now-playing',
  seek: 'music:seek',
  getLyrics: 'music:get-lyrics',
  setVolume: 'music:set-volume',
} as const

export const MUSIC_INVOKE_ALLOWLIST = [
  MUSIC_INVOKE.pickFiles,
  MUSIC_INVOKE.openPlatform,
  MUSIC_INVOKE.mediaCommand,
  MUSIC_INVOKE.getNowPlaying,
  MUSIC_INVOKE.seek,
  MUSIC_INVOKE.getLyrics,
  MUSIC_INVOKE.setVolume,
] as const

export interface MusicInvokeMap {
  [MUSIC_INVOKE.pickFiles]: { args: []; result: OperationResult<readonly LocalAudioTrack[]> }
  [MUSIC_INVOKE.openPlatform]: { args: [platform: MusicPlatformId]; result: OperationResult }
  [MUSIC_INVOKE.mediaCommand]: { args: [command: MediaCommand]; result: OperationResult }
  [MUSIC_INVOKE.getNowPlaying]: { args: []; result: OperationResult<NowPlayingInfo> }
  [MUSIC_INVOKE.seek]: { args: [positionSec: number]; result: OperationResult }
  [MUSIC_INVOKE.getLyrics]: {
    args: [artist: string, title: string]
    result: OperationResult<TrackLyrics | null>
  }
  [MUSIC_INVOKE.setVolume]: { args: [level: number]; result: OperationResult }
}

export interface PlanetoMusicApi {
  pickFiles(): Promise<OperationResult<readonly LocalAudioTrack[]>>
  openPlatform(platform: MusicPlatformId): Promise<OperationResult>
  mediaCommand(command: MediaCommand): Promise<OperationResult>
  getNowPlaying(): Promise<OperationResult<NowPlayingInfo>>
  seek(positionSec: number): Promise<OperationResult>
  getLyrics(artist: string, title: string): Promise<OperationResult<TrackLyrics | null>>
  setVolume(level: number): Promise<OperationResult>
}
