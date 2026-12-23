import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { MediaCommand, NowPlayingInfo, SyncedLyricLine, TrackLyrics } from '@shared/music'
import { powershellPath } from '../core/system32'

const execFileAsync = promisify(execFile)

const VK_CODE: Readonly<Record<MediaCommand, number>> = {
  'play-pause': 0xb3,
  next: 0xb0,
  previous: 0xb1,
}

const EMPTY_NOW_PLAYING: NowPlayingInfo = {
  running: false,
  playing: false,
  title: null,
  artist: null,
  source: 'none',
  artworkUrl: null,
  positionSec: null,
  durationSec: null,
}

/** Sends a Windows virtual media key to control Spotify / active system media player. */
export async function sendWindowsMediaCommand(command: MediaCommand): Promise<void> {
  if (process.platform !== 'win32') return
  const vk = VK_CODE[command]
  const script = [
    'Add-Type -TypeDefinition @"',
    'using System.Runtime.InteropServices;',
    'public static class MediaKeys {',
    '  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, uint dwExtraInfo);',
    '}',
    '"@',
    `[MediaKeys]::keybd_event(${vk}, 0, 0, 0)`,
    `[MediaKeys]::keybd_event(${vk}, 0, 2, 0)`,
  ].join('\n')
  await execFileAsync(powershellPath(), ['-NoProfile', '-NonInteractive', '-Command', script], {
    timeout: 5000,
    windowsHide: true,
  })
}

/**
 * Queries Windows GlobalSystemMediaTransportControls (GSMTC) for real Spotify metadata:
 * title, artist, album artwork (base64 data URL), playback status, position and duration.
 */
async function queryWindowsGsmtc(): Promise<NowPlayingInfo | null> {
  const script = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
function Await($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(2000) | Out-Null
  return $netTask.Result
}
[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime] | Out-Null
[Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime] | Out-Null
$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$sessions = $mgr.GetSessions()
$session = $null
foreach ($s in $sessions) {
  if ($s.SourceAppUserModelId -match 'Spotify') { $session = $s; break }
}
if (-not $session) { exit 0 }
$props = Await ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
$info = $session.GetPlaybackInfo()
$timeline = $session.GetTimelineProperties()
$art = $null
if ($props.Thumbnail) {
  try {
    $stream = Await ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
    $asStream = [System.IO.WindowsRuntimeStreamExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsStreamForRead' -and $_.GetParameters().Count -eq 1 } | Select-Object -First 1
    if ($stream -and $asStream) {
      $netStream = $asStream.Invoke($null, @($stream))
      $ms = New-Object System.IO.MemoryStream
      $netStream.CopyTo($ms)
      $bytes = $ms.ToArray()
      if ($bytes.Length -gt 8 -and $bytes.Length -lt 2097152) {
        $mime = if ($bytes[0] -eq 0x89 -and $bytes[1] -eq 0x50) { 'image/png' } elseif ($bytes[0] -eq 0x52 -and $bytes[1] -eq 0x49) { 'image/webp' } else { 'image/jpeg' }
        $art = "data:$mime;base64," + [Convert]::ToBase64String($bytes)
      }
      $ms.Dispose()
      $netStream.Dispose()
    }
  } catch {}
}
$playing = $info -and ($info.PlaybackStatus.ToString() -eq 'Playing')
$dur = if ($timeline -and $timeline.EndTime.TotalSeconds -gt 0) { [Math]::Round($timeline.EndTime.TotalSeconds, 2) } else { $null }
$elapsed = if ($playing -and $timeline -and $timeline.LastUpdatedTime.Year -gt 1900) {
  [Math]::Max(0, ([DateTimeOffset]::UtcNow - $timeline.LastUpdatedTime).TotalSeconds)
} else { 0 }
$pos = if ($dur -gt 0) { [Math]::Min($dur, [Math]::Round($timeline.Position.TotalSeconds + $elapsed, 2)) } else { $null }
@{
  running = $true
  playing = $playing
  title = if ($props.Title) { [string]$props.Title } else { $null }
  artist = if ($props.Artist) { [string]$props.Artist } else { $null }
  artworkUrl = $art
  positionSec = $pos
  durationSec = $dur
} | ConvertTo-Json -Compress
`
  try {
    const { stdout } = await execFileAsync(
      powershellPath(),
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { timeout: 3500, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
    )
    const trimmed = stdout.trim()
    if (!trimmed) return null
    const parsed = JSON.parse(trimmed) as {
      running?: boolean
      playing?: boolean
      title?: string | null
      artist?: string | null
      artworkUrl?: string | null
      positionSec?: number | null
      durationSec?: number | null
    }
    return {
      running: Boolean(parsed.running),
      playing: Boolean(parsed.playing),
      title: typeof parsed.title === 'string' && parsed.title.length > 0 ? parsed.title : null,
      artist: typeof parsed.artist === 'string' && parsed.artist.length > 0 ? parsed.artist : null,
      source: 'spotify',
      artworkUrl: typeof parsed.artworkUrl === 'string' ? parsed.artworkUrl : null,
      positionSec: typeof parsed.positionSec === 'number' ? parsed.positionSec : null,
      durationSec: typeof parsed.durationSec === 'number' ? parsed.durationSec : null,
    }
  } catch {
    return null
  }
}

/** Reads currently playing artist, track, cover art and timeline from Spotify Desktop on Windows. */
export async function queryWindowsSpotify(): Promise<NowPlayingInfo> {
  if (process.platform !== 'win32') return EMPTY_NOW_PLAYING

  const gsmtc = await queryWindowsGsmtc()
  if (gsmtc && gsmtc.running) return gsmtc

  try {
    const script =
      '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Get-Process -Name Spotify -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -ne "" } | Select-Object -First 1 -ExpandProperty MainWindowTitle'
    const { stdout } = await execFileAsync(
      powershellPath(),
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { timeout: 3000, windowsHide: true },
    )
    const raw = stdout.trim()
    if (!raw) return EMPTY_NOW_PLAYING
    if (raw === 'Spotify' || raw === 'Spotify Free' || raw === 'Spotify Premium') {
      return { ...EMPTY_NOW_PLAYING, running: true, source: 'spotify' }
    }
    const sep = raw.indexOf(' - ')
    if (sep > 0) {
      return {
        ...EMPTY_NOW_PLAYING,
        running: true,
        playing: true,
        artist: raw.slice(0, sep).trim(),
        title: raw.slice(sep + 3).trim(),
        source: 'spotify',
      }
    }
    return {
      ...EMPTY_NOW_PLAYING,
      running: true,
      playing: true,
      title: raw,
      artist: 'Spotify',
      source: 'spotify',
    }
  } catch {
    return EMPTY_NOW_PLAYING
  }
}

let activeSeekTimer: Promise<void> | null = null
let pendingSeekSec: number | null = null

async function runSeekPowerShell(positionSec: number): Promise<void> {
  const clampedSec = Math.max(0, Math.min(86400, positionSec))
  const ticks = Math.round(clampedSec * 10_000_000)
  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
function Await($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(2000) | Out-Null
  return $netTask.Result
}
[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime] | Out-Null
$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$session = $mgr.GetSessions() | Where-Object { $_.SourceAppUserModelId -match 'Spotify' } | Select-Object -First 1
if ($session) {
  $null = Await ($session.TryChangePlaybackPositionAsync([int64]${ticks})) ([bool])
}
`
  await execFileAsync(powershellPath(), ['-NoProfile', '-NonInteractive', '-Command', script], {
    timeout: 4000,
    windowsHide: true,
  })
}

/**
 * Seeks the active Windows Spotify Desktop GSMTC session to `positionSec`.
 * Coalesces rapid seeks so only the latest target position executes cleanly in order.
 */
export async function seekWindowsSpotify(positionSec: number): Promise<void> {
  if (process.platform !== 'win32') return
  pendingSeekSec = positionSec
  if (activeSeekTimer) {
    await activeSeekTimer
    return
  }
  activeSeekTimer = (async () => {
    try {
      while (pendingSeekSec !== null) {
        const next = pendingSeekSec
        pendingSeekSec = null
        await runSeekPowerShell(next)
      }
    } finally {
      activeSeekTimer = null
    }
  })()
  await activeSeekTimer
}

let activeVolTimer: Promise<void> | null = null
let pendingVolLevel: number | null = null

async function runVolumePowerShell(level: number): Promise<void> {
  const clamped = Math.max(0, Math.min(1, level))
  const script = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class PlanetoSpotifyAudio {
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator {}
  [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator {
    int NotImpl1();
    [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppDevice);
  }
  [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice {
    [PreserveSig] int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
  }
  [Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionManager2 {
    int NotImpl1(); int NotImpl2();
    [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator SessionEnum);
  }
  [Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionEnumerator {
    [PreserveSig] int GetCount(out int SessionCount);
    [PreserveSig] int GetSession(int SessionCount, out IAudioSessionControl2 Session);
  }
  [Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionControl2 {
    int NotImpl0(); int NotImpl1(); int NotImpl2(); int NotImpl3(); int NotImpl4(); int NotImpl5(); int NotImpl6(); int NotImpl7(); int NotImpl8();
    [PreserveSig] int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
    [PreserveSig] int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
    [PreserveSig] int GetProcessId(out uint pRetVal);
  }
  [Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISimpleAudioVolume {
    [PreserveSig] int SetMasterVolume(float fLevel, ref Guid EventContext);
    [PreserveSig] int GetMasterVolume(out float pfLevel);
  }
  public static void SetVolume(int[] pids, float level) {
    var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
    IMMDevice device; enumerator.GetDefaultAudioEndpoint(0, 1, out device);
    Guid iid = typeof(IAudioSessionManager2).GUID;
    object o; device.Activate(ref iid, 23, IntPtr.Zero, out o);
    var mgr = (IAudioSessionManager2)o;
    IAudioSessionEnumerator se; mgr.GetSessionEnumerator(out se);
    int count; se.GetCount(out count);
    Guid ctx = Guid.Empty;
    for (int i = 0; i < count; i++) {
      IAudioSessionControl2 ctl; se.GetSession(i, out ctl);
      uint pid; ctl.GetProcessId(out pid);
      if (Array.IndexOf(pids, (int)pid) >= 0) {
        var vol = (ISimpleAudioVolume)ctl;
        vol.SetMasterVolume(level, ref ctx);
      }
    }
  }
}
"@
$pids = @(Get-Process -Name Spotify -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id)
if ($pids.Count -gt 0) { [PlanetoSpotifyAudio]::SetVolume($pids, [float]${clamped.toFixed(3)}) }
`
  await execFileAsync(powershellPath(), ['-NoProfile', '-NonInteractive', '-Command', script], {
    timeout: 4000,
    windowsHide: true,
  })
}

/**
 * Sets the Windows Volume Mixer level (0..1) of the running Spotify.exe audio session.
 * Coalesces rapid slider drags so only the latest level executes cleanly.
 */
export async function setWindowsSpotifyVolume(level: number): Promise<void> {
  if (process.platform !== 'win32') return
  pendingVolLevel = level
  if (activeVolTimer) {
    await activeVolTimer
    return
  }
  activeVolTimer = (async () => {
    try {
      while (pendingVolLevel !== null) {
        const next = pendingVolLevel
        pendingVolLevel = null
        await runVolumePowerShell(next)
      }
    } finally {
      activeVolTimer = null
    }
  })()
  await activeVolTimer
}

const LYRICS_CACHE = new Map<string, TrackLyrics | null>()
const LRC_LINE_RE = /^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/

function parseLrc(raw: string): readonly SyncedLyricLine[] {
  const lines: SyncedLyricLine[] = []
  for (const row of raw.split(/\r?\n/)) {
    const match = LRC_LINE_RE.exec(row.trim())
    if (!match) continue
    const min = Number(match[1])
    const sec = Number(match[2])
    const fracRaw = match[3] ?? '0'
    const frac = Number(fracRaw) / 10 ** fracRaw.length
    const text = (match[4] ?? '').trim()
    if (!text) continue
    lines.push({ timeSec: min * 60 + sec + frac, text })
  }
  return lines
}

interface LrclibRecord {
  readonly syncedLyrics?: string | null
  readonly plainLyrics?: string | null
  readonly instrumental?: boolean
}

function toTrackLyrics(record: LrclibRecord | null | undefined): TrackLyrics | null {
  if (!record || record.instrumental) return null
  const synced =
    typeof record.syncedLyrics === 'string' && record.syncedLyrics.trim().length > 0
      ? parseLrc(record.syncedLyrics)
      : []
  const plain =
    typeof record.plainLyrics === 'string' && record.plainLyrics.trim().length > 0
      ? record.plainLyrics.trim()
      : null
  if (synced.length === 0 && !plain) return null
  return { synced, plain }
}

/** Fetches real synced/plain song lyrics from LRCLIB (cached in memory). */
export async function fetchTrackLyrics(artist: string, title: string): Promise<TrackLyrics | null> {
  const cleanArtist = artist.trim()
  const cleanTitle = title.trim()
  if (!cleanArtist || !cleanTitle) return null

  const cacheKey = `${cleanArtist.toLowerCase()}::${cleanTitle.toLowerCase()}`
  if (LYRICS_CACHE.has(cacheKey)) return LYRICS_CACHE.get(cacheKey) ?? null

  const saveCache = (value: TrackLyrics | null): TrackLyrics | null => {
    if (LYRICS_CACHE.size >= 64) {
      const oldest = LYRICS_CACHE.keys().next().value
      if (oldest !== undefined) LYRICS_CACHE.delete(oldest)
    }
    LYRICS_CACHE.set(cacheKey, value)
    return value
  }

  try {
    const headers = { 'User-Agent': 'PlanetoIDE (https://github.com/nullbytex86/PlanetoIDE)' }
    let fallbackPlain: TrackLyrics | null = null

    const exactUrl = `https://lrclib.net/api/get?artist_name=${encodeURIComponent(cleanArtist)}&track_name=${encodeURIComponent(cleanTitle)}`
    const exactRes = await fetch(exactUrl, { headers, signal: AbortSignal.timeout(5000) })
    if (exactRes.ok) {
      const parsed = toTrackLyrics((await exactRes.json()) as LrclibRecord)
      if (parsed && parsed.synced.length > 0) return saveCache(parsed)
      if (parsed) fallbackPlain = parsed
    }

    const searchUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(`${cleanArtist} ${cleanTitle}`)}`
    const searchRes = await fetch(searchUrl, { headers, signal: AbortSignal.timeout(5000) })
    if (searchRes.ok) {
      const list = (await searchRes.json()) as readonly LrclibRecord[]
      if (Array.isArray(list)) {
        const syncedMatch = list.find(
          (item) => typeof item.syncedLyrics === 'string' && item.syncedLyrics.trim().length > 0,
        )
        if (syncedMatch) {
          const parsedSynced = toTrackLyrics(syncedMatch)
          if (parsedSynced) return saveCache(parsedSynced)
        }
        if (!fallbackPlain) {
          const plainMatch = list.find((item) => item.plainLyrics)
          fallbackPlain = toTrackLyrics(plainMatch)
        }
      }
    }
    return saveCache(fallbackPlain)
  } catch {
    return null
  }
}
