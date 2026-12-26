import { readFile, stat } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import { dialog, shell, type BrowserWindow } from 'electron'
import {
  MEDIA_COMMANDS,
  MUSIC_INVOKE,
  MUSIC_INVOKE_ALLOWLIST,
  MUSIC_PLATFORMS,
  type LocalAudioTrack,
  type MediaCommand,
  type MusicInvokeMap,
  type MusicPlatformId,
} from '@shared/music'
import { failure, success } from '../core/ipc-guard'
import type { ToolDomain } from '../core/tool-domain'
import {
  queryMacSpotify,
  seekMacSpotify,
  sendMacMediaCommand,
  setMacSpotifyVolume,
} from './macSpotify'
import {
  fetchTrackLyrics,
  queryWindowsSpotify,
  seekWindowsSpotify,
  sendWindowsMediaCommand,
  setWindowsSpotifyVolume,
} from './mediaControl'
import { localize } from '../core/localize'

export const PLATFORM_URLS: Readonly<Record<MusicPlatformId, string>> = {
  spotify: 'https://open.spotify.com',
  larpify: 'https://larpify.com',
  'youtube-music': 'https://music.youtube.com',
  'apple-music': 'https://music.apple.com',
  soundcloud: 'https://soundcloud.com',
}

/** The desktop player of this system; elsewhere the Windows functions do nothing. */
const PLAYER =
  process.platform === 'darwin'
    ? {
        command: sendMacMediaCommand,
        query: queryMacSpotify,
        seek: seekMacSpotify,
        setVolume: setMacSpotifyVolume,
      }
    : {
        command: sendWindowsMediaCommand,
        query: queryWindowsSpotify,
        seek: seekWindowsSpotify,
        setVolume: setWindowsSpotifyVolume,
      }

const MIME_BY_EXT: Readonly<Record<string, string>> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
}

const MAX_AUDIO_BYTES = 20 * 1024 * 1024
const isEmpty = (args: readonly unknown[]): args is [] => args.length === 0
export const isPlatformArg = (args: readonly unknown[]): args is [MusicPlatformId] =>
  args.length === 1 &&
  typeof args[0] === 'string' &&
  (MUSIC_PLATFORMS as readonly string[]).includes(args[0])
export const isMediaCommandArg = (args: readonly unknown[]): args is [MediaCommand] =>
  args.length === 1 &&
  typeof args[0] === 'string' &&
  (MEDIA_COMMANDS as readonly string[]).includes(args[0])
const isSeekArg = (args: readonly unknown[]): args is [number] =>
  args.length === 1 && typeof args[0] === 'number' && Number.isFinite(args[0]) && args[0] >= 0
const isVolumeArg = (args: readonly unknown[]): args is [number] =>
  args.length === 1 &&
  typeof args[0] === 'number' &&
  Number.isFinite(args[0]) &&
  args[0] >= 0 &&
  args[0] <= 1
const isLyricsArg = (args: readonly unknown[]): args is [string, string] =>
  args.length === 2 &&
  typeof args[0] === 'string' &&
  typeof args[1] === 'string' &&
  args[0].length <= 200 &&
  args[1].length <= 200

export function createMusicDomain(
  getWindow: () => BrowserWindow | null,
): ToolDomain<MusicInvokeMap> {
  return {
    allowlist: MUSIC_INVOKE_ALLOWLIST,
    onWorkspaceClosed: () => undefined,
    validators: {
      [MUSIC_INVOKE.pickFiles]: isEmpty,
      [MUSIC_INVOKE.openPlatform]: isPlatformArg,
      [MUSIC_INVOKE.mediaCommand]: isMediaCommandArg,
      [MUSIC_INVOKE.getNowPlaying]: isEmpty,
      [MUSIC_INVOKE.seek]: isSeekArg,
      [MUSIC_INVOKE.getLyrics]: isLyricsArg,
      [MUSIC_INVOKE.setVolume]: isVolumeArg,
    },
    handlers: {
      [MUSIC_INVOKE.pickFiles]: async () => {
        const win = getWindow()
        const opts = {
          title: localize('Add Audio Files'),
          properties: ['openFile' as const, 'multiSelections' as const],
          filters: [
            { name: localize('Audio Files'), extensions: ['mp3', 'wav', 'ogg', 'm4a', 'flac'] },
          ],
        }
        const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
        if (res.canceled || res.filePaths.length === 0) {
          return failure('CANCELLED', 'No audio files were selected.')
        }
        const tracks: LocalAudioTrack[] = []
        for (const filePath of res.filePaths.slice(0, 12)) {
          try {
            const info = await stat(filePath)
            if (info.size > MAX_AUDIO_BYTES) continue
            const ext = extname(filePath).toLowerCase()
            const mime = MIME_BY_EXT[ext] ?? 'audio/mpeg'
            const buf = await readFile(filePath)
            tracks.push({
              id: `track-${Date.now().toString(36)}-${tracks.length}`,
              title: basename(filePath, ext),
              mime,
              dataUrl: `data:${mime};base64,${buf.toString('base64')}`,
            })
          } catch {
            // Skip unreadable audio files.
          }
        }
        return success(tracks)
      },
      [MUSIC_INVOKE.openPlatform]: async (platform) => {
        try {
          await shell.openExternal(PLATFORM_URLS[platform])
          return success()
        } catch {
          return failure('IO_ERROR', 'Could not open the streaming platform.')
        }
      },
      [MUSIC_INVOKE.mediaCommand]: async (command) => {
        try {
          await PLAYER.command(command)
          return success()
        } catch {
          return failure('IO_ERROR', 'Could not send media control command.')
        }
      },
      [MUSIC_INVOKE.getNowPlaying]: async () => success(await PLAYER.query()),
      [MUSIC_INVOKE.seek]: async (positionSec) => {
        try {
          await PLAYER.seek(positionSec)
          return success()
        } catch {
          return failure('IO_ERROR', 'Could not seek playback position.')
        }
      },
      [MUSIC_INVOKE.getLyrics]: async (artist, title) =>
        success(await fetchTrackLyrics(artist, title)),
      [MUSIC_INVOKE.setVolume]: async (level) => {
        try {
          await PLAYER.setVolume(level)
          return success()
        } catch {
          return failure('IO_ERROR', 'Could not update Spotify volume.')
        }
      },
    },
  }
}
