/**
 * Spotify Desktop on macOS, through its scripting interface. JavaScript for Automation rather than
 * AppleScript: numbers do not depend on the system language and the answer is plain JSON.
 *
 * The first call makes macOS ask the user whether PlanetoIDE may control Spotify.
 */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { MediaCommand, NowPlayingInfo } from '@shared/music'

const execFileAsync = promisify(execFile)

/** Long enough for the user to answer the permission question of macOS. */
const COMMAND_TIMEOUT_MS = 30_000
const QUERY_TIMEOUT_MS = 5000
const ARTWORK_TIMEOUT_MS = 5000
const ARTWORK_BYTES = 2 * 1024 * 1024

const EMPTY: NowPlayingInfo = {
  running: false,
  playing: false,
  title: null,
  artist: null,
  source: 'none',
  artworkUrl: null,
  positionSec: null,
  durationSec: null,
}

const ACTIONS: Readonly<Record<MediaCommand, string>> = {
  'play-pause': 'app.playpause()',
  next: 'app.nextTrack()',
  previous: 'app.previousTrack()',
}

/** `running()` does not start Spotify; every other call would. */
const whenRunning = (body: string) =>
  `const app = Application('Spotify'); if (app.running()) { ${body} }`

const QUERY = `(() => {
  const app = Application('Spotify')
  if (!app.running()) return ''
  const state = app.playerState()
  if (state === 'stopped') return JSON.stringify({ state })
  const track = app.currentTrack
  return JSON.stringify({
    state,
    title: track.name(),
    artist: track.artist(),
    artwork: track.artworkUrl(),
    durationMs: track.duration(),
    positionSec: app.playerPosition(),
  })
})()`

async function run(script: string, timeout: number): Promise<string> {
  const { stdout } = await execFileAsync('/usr/bin/osascript', ['-l', 'JavaScript', '-e', script], {
    timeout,
  })
  return stdout.trim()
}

const text = (value: unknown) => (typeof value === 'string' && value !== '' ? value : null)
const amount = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null

/** What `QUERY` printed; `artworkUrl` is still the web address. */
export function parseSpotifyState(output: string): NowPlayingInfo {
  if (output === '') return EMPTY
  let parsed: Record<string, unknown>
  try {
    parsed = JSON.parse(output) as Record<string, unknown>
  } catch {
    return EMPTY
  }
  const durationMs = amount(parsed.durationMs)
  return {
    running: true,
    playing: parsed.state === 'playing',
    title: text(parsed.title),
    artist: text(parsed.artist),
    source: 'spotify',
    artworkUrl: text(parsed.artwork),
    positionSec: amount(parsed.positionSec),
    durationSec: durationMs === null || durationMs === 0 ? null : durationMs / 1000,
  }
}

/** Covers come only from Spotify's own image server. */
export function isSpotifyArtwork(address: string): boolean {
  try {
    const url = new URL(address)
    return url.protocol === 'https:' && url.hostname.endsWith('.scdn.co')
  } catch {
    return false
  }
}

/** The last cover: the state is asked for every few seconds, the cover changes with the track. */
let cover: { readonly address: string; readonly data: Promise<string | null> } | null = null

async function downloadCover(address: string): Promise<string | null> {
  try {
    const response = await fetch(address, { signal: AbortSignal.timeout(ARTWORK_TIMEOUT_MS) })
    const type = response.headers.get('content-type')?.split(';')[0] ?? ''
    if (!response.ok || !/^image\/(jpeg|png|webp)$/.test(type)) return null
    const bytes = Buffer.from(await response.arrayBuffer())
    if (bytes.length > ARTWORK_BYTES) return null
    return `data:${type};base64,${bytes.toString('base64')}`
  } catch {
    return null
  }
}

/** A data URL, as on Windows: the renderer loads no remote images. */
function coverData(address: string | null): Promise<string | null> {
  if (address === null || !isSpotifyArtwork(address)) return Promise.resolve(null)
  if (cover?.address !== address) cover = { address, data: downloadCover(address) }
  return cover.data
}

export async function queryMacSpotify(): Promise<NowPlayingInfo> {
  try {
    const state = parseSpotifyState(await run(QUERY, QUERY_TIMEOUT_MS))
    return { ...state, artworkUrl: await coverData(state.artworkUrl ?? null) }
  } catch {
    // Spotify is not installed, or the user refused the permission.
    return EMPTY
  }
}

export async function sendMacMediaCommand(command: MediaCommand): Promise<void> {
  await run(whenRunning(ACTIONS[command]), COMMAND_TIMEOUT_MS)
}

/** Runs only the latest of many quick calls, as when a slider is dragged. */
function latestOnly(action: (value: number) => Promise<void>): (value: number) => Promise<void> {
  let pending: number | null = null
  let active: Promise<void> | null = null
  const drain = async () => {
    try {
      while (pending !== null) {
        const next = pending
        pending = null
        await action(next)
      }
    } finally {
      active = null
    }
  }
  return (value) => {
    pending = value
    active ??= drain()
    return active
  }
}

const clamp = (value: number, max: number) => Math.max(0, Math.min(max, value))

export const seekMacSpotify = latestOnly(async (positionSec) => {
  const target = clamp(positionSec, 86_400).toFixed(2)
  await run(whenRunning(`app.playerPosition = ${target}`), COMMAND_TIMEOUT_MS)
})

/** `level` is 0..1, Spotify counts to 100. */
export const setMacSpotifyVolume = latestOnly(async (level) => {
  const target = Math.round(clamp(level, 1) * 100)
  await run(whenRunning(`app.soundVolume = ${target}`), COMMAND_TIMEOUT_MS)
})
