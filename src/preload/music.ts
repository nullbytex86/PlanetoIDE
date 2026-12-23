import { MUSIC_INVOKE, type PlanetoMusicApi } from '@shared/music'
import { invoke } from './bridge'

export const musicApi: PlanetoMusicApi = {
  pickFiles: () => invoke(MUSIC_INVOKE.pickFiles),
  openPlatform: (platform) => invoke(MUSIC_INVOKE.openPlatform, platform),
  mediaCommand: (command) => invoke(MUSIC_INVOKE.mediaCommand, command),
  getNowPlaying: () => invoke(MUSIC_INVOKE.getNowPlaying),
  seek: (positionSec) => invoke(MUSIC_INVOKE.seek, positionSec),
  getLyrics: (artist, title) => invoke(MUSIC_INVOKE.getLyrics, artist, title),
  setVolume: (level) => invoke(MUSIC_INVOKE.setVolume, level),
}
