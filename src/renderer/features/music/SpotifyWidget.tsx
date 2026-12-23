import type { NowPlayingInfo, TrackLyrics } from '@shared/music'
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FolderPlus,
  MicVocal,
  Pause,
  Play,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import spotifySvg from '../../assets/music/spotify.svg?raw'
import { cx } from '../../components/ui/cx'
import { IconButton } from '../../components/ui/IconButton'
import { Tooltip } from '../../components/ui/Tooltip'
import { useT } from '../../i18n'
import { planeto } from '../../services/planeto'
import { useMusicStore } from '../../state/musicStore'
import { tr } from '../../i18n/tr'

const HEIGHT_STORAGE_KEY = 'planeto.spotify.height'
const DEFAULT_HEIGHT = 164
const MIN_HEIGHT = 154
const MAX_HEIGHT = 480
const EXPANDED_THRESHOLD = 232
const LYRICS_MIN_HEIGHT = 340

function readStoredHeight(): number {
  try {
    const raw = window.localStorage.getItem(HEIGHT_STORAGE_KEY)
    const parsed = raw ? Number(raw) : Number.NaN
    if (Number.isFinite(parsed)) {
      return Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.round(parsed)))
    }
  } catch {
    // Ignore storage access failures.
  }
  return DEFAULT_HEIGHT
}

/** Official Spotify SVG mark loaded locally from `simple-icons@16.41.0`. */
function SpotifyBrandIcon({ className }: { readonly className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        'inline-flex shrink-0 items-center justify-center text-[#1DB954] [&>svg]:h-full [&>svg]:w-full [&_path]:fill-current',
        className,
      )}
      dangerouslySetInnerHTML={{ __html: spotifySvg }}
    />
  )
}

function formatTime(sec: number | null | undefined): string {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec < 0) return '0:00'
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

/** Extracts a subtle ambient RGB tint from real album artwork without blocking rendering. */
function useArtworkTint(artworkUrl: string | null | undefined): string | null {
  const [tint, setTint] = useState<{ readonly url: string; readonly rgb: string } | null>(null)

  useEffect(() => {
    if (!artworkUrl) return
    let cancelled = false
    const img = new Image()
    img.onload = () => {
      if (cancelled) return
      try {
        const canvas = document.createElement('canvas')
        canvas.width = 8
        canvas.height = 8
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.drawImage(img, 0, 0, 8, 8)
        const { data } = ctx.getImageData(0, 0, 8, 8)
        let r = 0
        let g = 0
        let b = 0
        const count = data.length / 4
        for (let i = 0; i < data.length; i += 4) {
          r += data[i] ?? 0
          g += data[i + 1] ?? 0
          b += data[i + 2] ?? 0
        }
        setTint({
          url: artworkUrl,
          rgb: `${Math.round(r / count)}, ${Math.round(g / count)}, ${Math.round(b / count)}`,
        })
      } catch {
        // Ignore tainted/unreadable image data.
      }
    }
    img.src = artworkUrl
    return () => {
      cancelled = true
    }
  }, [artworkUrl])

  return artworkUrl && tint?.url === artworkUrl ? tint.rgb : null
}

export function SpotifyWidget() {
  const t = useT()
  const tracks = useMusicStore((state) => state.tracks)
  const activeIndex = useMusicStore((state) => state.activeIndex)
  const playing = useMusicStore((state) => state.playing)
  const volume = useMusicStore((state) => state.volume)
  const setPlaying = useMusicStore((state) => state.setPlaying)
  const setVolume = useMusicStore((state) => state.setVolume)
  const nextTrack = useMusicStore((state) => state.nextTrack)
  const prevTrack = useMusicStore((state) => state.prevTrack)
  const addLocalFiles = useMusicStore((state) => state.addLocalFiles)
  const openPlatform = useMusicStore((state) => state.openPlatform)

  const [nowPlaying, setNowPlaying] = useState<NowPlayingInfo | null>(null)
  const [collapsed, setCollapsed] = useState(false)
  const [height, setHeight] = useState<number>(readStoredHeight)
  const [resizing, setResizing] = useState(false)
  const [showVolume, setShowVolume] = useState(false)
  const [showLyrics, setShowLyrics] = useState(false)
  const [lyricsState, setLyricsState] = useState<{
    readonly key: string
    readonly data: TrackLyrics | null
  } | null>(null)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [spotifyPos, setSpotifyPos] = useState<number | null>(null)
  const [scrubPos, setScrubPos] = useState<number | null>(null)
  const [shuffle, setShuffle] = useState(false)
  const [repeat, setRepeat] = useState(false)

  const audioRef = useRef<HTMLAudioElement>(null)
  const activeLyricRef = useRef<HTMLButtonElement>(null)
  const isScrubbingRef = useRef(false)
  const seekLockedRef = useRef(false)
  const seekLockTimerRef = useRef<number | undefined>(undefined)
  const seekDebounceRef = useRef<number | undefined>(undefined)
  const volDebounceRef = useRef<number | undefined>(undefined)
  const lastTrackKeyRef = useRef<string | null>(null)
  const lastTickRef = useRef<number>(0)

  const currentTrack = tracks[activeIndex] ?? null
  const lyricsTrackKey =
    !currentTrack && nowPlaying?.artist && nowPlaying?.title
      ? `${nowPlaying.artist}::${nowPlaying.title}`
      : null
  const lyrics = lyricsTrackKey && lyricsState?.key === lyricsTrackKey ? lyricsState.data : null
  const hasLyrics = Boolean(lyrics && (lyrics.synced.length > 0 || lyrics.plain))

  // Persist user's stretched height
  useEffect(() => {
    try {
      window.localStorage.setItem(HEIGHT_STORAGE_KEY, String(height))
    } catch {
      // Ignore storage access failures.
    }
  }, [height])

  useEffect(
    () => () => {
      window.clearTimeout(seekDebounceRef.current)
      window.clearTimeout(seekLockTimerRef.current)
      window.clearTimeout(volDebounceRef.current)
    },
    [],
  )

  // Poll real Spotify Desktop playback & artwork on Windows without backward jumps.
  useEffect(() => {
    if (!planeto.music) return
    let active = true
    const poll = () => {
      void planeto.music?.getNowPlaying().then((res) => {
        if (!active || !res.ok) return
        const info = res.value
        setNowPlaying(info)
        // Never overwrite timeline while the user is scrubbing or right after a seek
        if (isScrubbingRef.current || seekLockedRef.current) return
        const nextKey = info.artist && info.title ? `${info.artist}::${info.title}` : null
        const trackChanged = nextKey !== lastTrackKeyRef.current
        lastTrackKeyRef.current = nextKey
        const serverPos = typeof info.positionSec === 'number' ? info.positionSec : null
        setSpotifyPos((prev) => {
          if (serverPos === null) return null
          // On the same playing track, ignore sub-1.2s poll jitter so lyrics never jump backwards
          if (!trackChanged && info.playing && prev !== null && Math.abs(serverPos - prev) < 1.2) {
            return prev
          }
          return serverPos
        })
      })
    }
    poll()
    const timer = window.setInterval(poll, 3000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [])

  // Fetch real lyrics from LRCLIB whenever the active Spotify track changes.
  useEffect(() => {
    if (!lyricsTrackKey || !nowPlaying?.artist || !nowPlaying?.title || !planeto.music) return
    let active = true
    void planeto.music.getLyrics(nowPlaying.artist, nowPlaying.title).then((res) => {
      if (!active || !res.ok) return
      setLyricsState({ key: lyricsTrackKey, data: res.value })
    })
    return () => {
      active = false
    }
  }, [lyricsTrackKey, nowPlaying?.artist, nowPlaying?.title])

  // Drift-free wall-clock timeline interpolation while Spotify is playing so synced lyrics stay on beat.
  const hasSpotifyPos = spotifyPos !== null
  useEffect(() => {
    if (currentTrack || !nowPlaying?.playing || !hasSpotifyPos) return
    const maxDur = nowPlaying.durationSec ?? Number.POSITIVE_INFINITY
    lastTickRef.current = performance.now()
    const tick = window.setInterval(() => {
      const now = performance.now()
      const dtSec = (now - lastTickRef.current) / 1000
      lastTickRef.current = now
      if (isScrubbingRef.current || dtSec <= 0 || dtSec > 2) return
      setSpotifyPos((prev) => (prev === null ? null : Math.min(maxDur, prev + dtSec)))
    }, 200)
    return () => window.clearInterval(tick)
  }, [currentTrack, nowPlaying?.playing, nowPlaying?.durationSec, hasSpotifyPos])

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume
  }, [volume])

  const updateVolume = (next: number) => {
    setVolume(next)
    if (!currentTrack && planeto.music) {
      window.clearTimeout(volDebounceRef.current)
      volDebounceRef.current = window.setTimeout(() => {
        void planeto.music?.setVolume(next)
      }, 60)
    }
  }

  useEffect(() => {
    const audio = audioRef.current
    if (!audio || !currentTrack) return
    if (playing) void audio.play().catch(() => setPlaying(false))
    else audio.pause()
  }, [playing, currentTrack, setPlaying])

  const sendSystem = async (cmd: 'play-pause' | 'next' | 'previous') => {
    seekLockedRef.current = false
    window.clearTimeout(seekLockTimerRef.current)
    await planeto.music?.mediaCommand(cmd)
    window.setTimeout(() => {
      void planeto.music?.getNowPlaying().then((res) => {
        if (!res.ok) return
        setNowPlaying(res.value)
        setSpotifyPos(typeof res.value.positionSec === 'number' ? res.value.positionSec : null)
      })
    }, 350)
  }

  /**
   * Commits a seek target cleanly: locks out stale background polls for 1.8s and
   * debounces rapid scrubs so Spotify receives only the latest position without jumping back.
   */
  const commitSeek = (targetSec: number) => {
    if (currentTrack) {
      setCurrentTime(targetSec)
      if (audioRef.current) audioRef.current.currentTime = targetSec
      return
    }
    setSpotifyPos(targetSec)
    seekLockedRef.current = true
    window.clearTimeout(seekLockTimerRef.current)
    seekLockTimerRef.current = window.setTimeout(() => {
      seekLockedRef.current = false
    }, 1800)
    window.clearTimeout(seekDebounceRef.current)
    seekDebounceRef.current = window.setTimeout(() => {
      void planeto.music?.seek(targetSec)
    }, 100)
  }

  const handlePlayPause = () => {
    if (currentTrack) setPlaying(!playing)
    else void sendSystem('play-pause')
  }

  const handlePrev = () => {
    if (currentTrack) prevTrack()
    else void sendSystem('previous')
  }

  const handleNext = () => {
    if (currentTrack) nextTrack()
    else void sendSystem('next')
  }

  const toggleLyrics = () => {
    if (!hasLyrics) return
    setShowLyrics((prev) => {
      const next = !prev
      if (next) {
        setCollapsed(false)
        setHeight((h) => Math.max(h, LYRICS_MIN_HEIGHT))
      }
      return next
    })
  }

  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    const startY = event.clientY
    const startH = height
    setResizing(true)
    const onMove = (moveEvent: PointerEvent) => {
      const delta = startY - moveEvent.clientY
      const next = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.round(startH + delta)))
      setHeight(next)
    }
    const onUp = () => {
      setResizing(false)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const isPlaying = currentTrack ? playing : Boolean(nowPlaying?.playing)
  const displayTitle = currentTrack
    ? currentTrack.title
    : nowPlaying?.title
      ? nowPlaying.title
      : nowPlaying?.running
        ? `Spotify (${t('spotify.paused')})`
        : 'Spotify'
  const displayArtist = currentTrack
    ? t('music.local')
    : nowPlaying?.artist
      ? nowPlaying.artist
      : nowPlaying?.running
        ? t('spotify.resumeHint')
        : t('spotify.openHint')

  const artworkUrl = currentTrack ? null : (nowPlaying?.artworkUrl ?? null)
  const ambientRgb = useArtworkTint(artworkUrl)
  const lyricsVisible = !collapsed && showLyrics && hasLyrics
  const isStretched = !collapsed && !lyricsVisible && height >= EXPANDED_THRESHOLD
  const expandedCoverSize = Math.min(204, Math.max(92, height - 180))

  const basePos = currentTrack ? currentTime : (spotifyPos ?? 0)
  const activePos = scrubPos ?? basePos
  const activeDur = currentTrack ? duration : (nowPlaying?.durationSec ?? 0)
  const hasTimeline = activeDur > 0
  const progressPct = hasTimeline ? Math.min(100, Math.max(0, (activePos / activeDur) * 100)) : 0

  // Active synced lyric index based on live playback position
  const activeLyricIndex = useMemo(() => {
    if (!lyrics || lyrics.synced.length === 0) return -1
    let idx = -1
    for (let i = 0; i < lyrics.synced.length; i++) {
      if ((lyrics.synced[i]?.timeSec ?? 0) <= activePos + 0.35) idx = i
      else break
    }
    return idx
  }, [lyrics, activePos])

  useEffect(() => {
    if (!lyricsVisible || activeLyricIndex < 0) return
    activeLyricRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [lyricsVisible, activeLyricIndex])

  const backgroundStyle = ambientRgb
    ? {
        backgroundImage: `radial-gradient(120% 100% at 20% 0%, rgba(${ambientRgb}, 0.3) 0%, rgba(17, 18, 22, 0.94) 72%, #111216 100%)`,
      }
    : {
        backgroundImage:
          'radial-gradient(110% 90% at 20% 0%, rgba(188, 147, 255, 0.09) 0%, rgba(17, 18, 22, 0.96) 72%, #111216 100%)',
      }

  const lyricsSurfaceStyle = ambientRgb
    ? {
        backgroundImage: `linear-gradient(180deg, rgba(${ambientRgb}, 0.24) 0%, rgba(17, 18, 22, 0.78) 100%)`,
      }
    : undefined

  const transportControls = (
    <div className="flex shrink-0 items-center gap-1">
      <IconButton
        label={t('spotify.prev')}
        tooltip={t('spotify.prev')}
        tooltipSide="top"
        icon={SkipBack}
        onClick={handlePrev}
        className="size-7 rounded-[7px] text-[#F4F4F6] hover:bg-[rgba(255,255,255,0.08)]"
      />
      <Tooltip text={isPlaying ? t('spotify.pause') : t('spotify.play')} side="top">
        <button
          type="button"
          aria-label={isPlaying ? t('spotify.pause') : t('spotify.play')}
          onClick={handlePlayPause}
          className="mx-0.5 flex size-9 items-center justify-center rounded-full bg-[#F4F4F6] text-[#111216] transition-transform duration-150 outline-none hover:scale-105 active:scale-95"
        >
          {isPlaying ? (
            <Pause aria-hidden="true" className="size-4 fill-current" />
          ) : (
            <Play aria-hidden="true" className="size-4 translate-x-[1px] fill-current" />
          )}
        </button>
      </Tooltip>
      <IconButton
        label={t('spotify.next')}
        tooltip={t('spotify.next')}
        tooltipSide="top"
        icon={SkipForward}
        onClick={handleNext}
        className="size-7 rounded-[7px] text-[#F4F4F6] hover:bg-[rgba(255,255,255,0.08)]"
      />
      <IconButton
        label={t('spotify.volume')}
        tooltip={t('spotify.volume')}
        tooltipSide="top"
        icon={volume === 0 ? VolumeX : Volume2}
        aria-pressed={showVolume}
        onClick={() => setShowVolume((v) => !v)}
        className={cx(
          'size-7 rounded-[7px] text-[#999BA8] hover:bg-[rgba(255,255,255,0.08)] hover:text-[#F4F4F6]',
          showVolume && 'bg-[rgba(255,255,255,0.08)] text-[#F4F4F6]',
        )}
      />
    </div>
  )

  return (
    <section
      aria-label="Spotify"
      style={{
        ...backgroundStyle,
        ...(collapsed ? undefined : { height }),
      }}
      className={cx(
        'relative flex shrink-0 flex-col border-t border-[rgba(255,255,255,0.08)] px-4 pt-2.5 pb-3.5 transition-[background-image] duration-300',
        resizing && 'select-none',
      )}
    >
      {/* Vertical drag-to-resize handle at the top edge */}
      {!collapsed && (
        <div
          role="separator"
          tabIndex={0}
          aria-orientation="horizontal"
          aria-label={tr('Resize Spotify player')}
          aria-valuemin={MIN_HEIGHT}
          aria-valuemax={MAX_HEIGHT}
          aria-valuenow={height}
          onPointerDown={startResize}
          onDoubleClick={() => setHeight(DEFAULT_HEIGHT)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowUp') {
              event.preventDefault()
              setHeight((h) => Math.min(MAX_HEIGHT, h + 20))
            } else if (event.key === 'ArrowDown') {
              event.preventDefault()
              setHeight((h) => Math.max(MIN_HEIGHT, h - 20))
            } else if (event.key === 'Home') {
              event.preventDefault()
              setHeight(DEFAULT_HEIGHT)
            }
          }}
          className="group absolute -top-[4px] right-0 left-0 z-20 flex h-2.5 cursor-row-resize items-center justify-center outline-none"
        >
          <span
            aria-hidden="true"
            className={cx(
              'h-[3px] w-9 rounded-full transition-colors duration-150',
              resizing
                ? 'bg-[#BC93FF]'
                : 'bg-transparent group-hover:bg-[#BC93FF]/70 group-focus-visible:bg-[#BC93FF]',
            )}
          />
        </div>
      )}

      <audio
        ref={audioRef}
        src={currentTrack?.dataUrl}
        loop={repeat}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
        onEnded={() => {
          if (!repeat) nextTrack()
        }}
      />

      {/* Top row: Spotify logo + title + actions */}
      <header
        className={cx('flex shrink-0 items-center justify-between gap-2', !collapsed && 'mb-2.5')}
      >
        <div className="flex min-w-0 items-center gap-2">
          <SpotifyBrandIcon className="size-5" />
          <h3 className="text-[14px] leading-5 font-semibold text-[#F4F4F6]">Spotify</h3>
          {nowPlaying?.running && !currentTrack && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#22C55E]">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-[#22C55E]" />
              {t('spotify.connected')}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <IconButton
            label={t('spotify.lyrics')}
            tooltip={hasLyrics ? t('spotify.lyrics') : t('spotify.noLyrics')}
            tooltipSide="top"
            icon={MicVocal}
            disabled={!hasLyrics}
            aria-pressed={lyricsVisible}
            onClick={toggleLyrics}
            className={cx(
              'size-7 rounded-[7px] text-[#999BA8] hover:bg-[rgba(255,255,255,0.08)] hover:text-[#F4F4F6]',
              lyricsVisible && 'bg-[#BC93FF]/18 text-[#BC93FF] hover:text-[#BC93FF]',
            )}
          />
          <IconButton
            label={t('spotify.addLocal')}
            tooltip={t('spotify.addLocal')}
            tooltipSide="top"
            icon={FolderPlus}
            onClick={() => void addLocalFiles()}
            className="size-7 rounded-[7px] text-[#999BA8] hover:bg-[rgba(255,255,255,0.08)] hover:text-[#F4F4F6]"
          />
          <IconButton
            label={t('spotify.openExternal')}
            tooltip={t('spotify.openExternal')}
            tooltipSide="top"
            icon={ExternalLink}
            onClick={() => void openPlatform('spotify')}
            className="size-7 rounded-[7px] text-[#999BA8] hover:bg-[rgba(255,255,255,0.08)] hover:text-[#F4F4F6]"
          />
          <IconButton
            label={collapsed ? t('spotify.expand') : t('spotify.collapse')}
            tooltip={collapsed ? t('spotify.expand') : t('spotify.collapse')}
            tooltipSide="top"
            icon={collapsed ? ChevronUp : ChevronDown}
            onClick={() => setCollapsed((v) => !v)}
            className="size-7 rounded-[7px] text-[#999BA8] hover:bg-[rgba(255,255,255,0.08)] hover:text-[#F4F4F6]"
          />
        </div>
      </header>

      {!collapsed && (
        <div className="flex min-h-0 flex-1 flex-col justify-between">
          {isStretched ? (
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2.5 pb-2">
              <div
                style={{ width: expandedCoverSize, height: expandedCoverSize }}
                className="relative shrink-0 overflow-hidden rounded-[12px] border border-[rgba(255,255,255,0.12)] bg-[#1A1B21] shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
              >
                {artworkUrl ? (
                  <img
                    src={artworkUrl}
                    alt={displayTitle}
                    className="size-full object-cover transition-opacity duration-200"
                  />
                ) : (
                  <div className="flex size-full items-center justify-center bg-gradient-to-br from-[#1DB954]/20 via-[#1A1B21] to-[#111216]">
                    <SpotifyBrandIcon className="size-12" />
                  </div>
                )}
              </div>

              <div className="flex w-full items-center justify-between gap-2 pt-0.5">
                <div className="min-w-0 flex-1">
                  <p
                    className="truncate text-[15px] leading-5 font-semibold text-[#F4F4F6]"
                    title={displayTitle}
                  >
                    {displayTitle}
                  </p>
                  <p
                    className="truncate text-[12px] leading-4 text-[#999BA8]"
                    title={displayArtist}
                  >
                    {displayArtist}
                  </p>
                </div>
                {transportControls}
              </div>
            </div>
          ) : (
            <div className="mb-2.5 flex shrink-0 items-center gap-3">
              <div className="relative size-12 shrink-0 overflow-hidden rounded-[8px] border border-[rgba(255,255,255,0.1)] bg-[#1A1B21]">
                {artworkUrl ? (
                  <img
                    src={artworkUrl}
                    alt={displayTitle}
                    className="size-full object-cover transition-opacity duration-200"
                  />
                ) : (
                  <div className="flex size-full items-center justify-center bg-gradient-to-br from-[#1DB954]/18 via-[#1A1B21] to-[#111216]">
                    <SpotifyBrandIcon className="size-6" />
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <p
                  className="truncate text-[14px] leading-5 font-semibold text-[#F4F4F6] transition-opacity duration-200"
                  title={displayTitle}
                >
                  {displayTitle}
                </p>
                <p
                  className="truncate text-[12px] leading-4 text-[#999BA8] transition-opacity duration-200"
                  title={displayArtist}
                >
                  {displayArtist}
                </p>
              </div>

              {transportControls}
            </div>
          )}

          {/* Spotify-style Lyrics Panel with live active line tracking & click-to-seek */}
          {lyricsVisible && lyrics && (
            <div
              aria-label={t('spotify.lyrics')}
              style={lyricsSurfaceStyle}
              className="mb-2.5 flex min-h-0 flex-1 flex-col overflow-hidden rounded-[12px] border border-[rgba(255,255,255,0.08)] bg-[#14151B]/80"
            >
              <div
                style={{
                  maskImage:
                    'linear-gradient(to bottom, transparent 0%, black 12%, black 88%, transparent 100%)',
                  WebkitMaskImage:
                    'linear-gradient(to bottom, transparent 0%, black 12%, black 88%, transparent 100%)',
                }}
                className="panel-thin-scroll min-h-0 flex-1 overflow-y-auto px-3.5 py-5"
              >
                {lyrics.synced.length > 0 ? (
                  <div className="flex flex-col gap-2">
                    {lyrics.synced.map((line, index) => {
                      const isCurrent = index === activeLyricIndex
                      const isPast = index < activeLyricIndex
                      return (
                        <button
                          key={`${line.timeSec}-${index}`}
                          ref={isCurrent ? activeLyricRef : undefined}
                          type="button"
                          onClick={() => commitSeek(line.timeSec)}
                          className={cx(
                            'group relative flex w-full items-baseline justify-between gap-2 rounded-[8px] px-2.5 py-1 text-left transition-all duration-200 hover:bg-white/[0.06] hover:text-white',
                            isCurrent
                              ? 'bg-white/[0.07] text-[15px] leading-[1.45] font-bold tracking-tight text-white'
                              : isPast
                                ? 'text-[14px] leading-[1.4] font-medium text-white/35'
                                : 'text-[14px] leading-[1.4] font-medium text-white/65',
                          )}
                        >
                          {isCurrent && (
                            <span
                              aria-hidden="true"
                              className="absolute top-1.5 bottom-1.5 left-0.5 w-[3px] rounded-full bg-[#BC93FF]"
                            />
                          )}
                          <span className="min-w-0 flex-1">{line.text}</span>
                          <span className="shrink-0 font-mono text-[10px] text-white/40 opacity-0 tabular-nums transition-opacity duration-150 group-hover:opacity-100">
                            {formatTime(line.timeSec)}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {(lyrics.plain ?? '').split(/\r?\n/).map((line, index) =>
                      line.trim() ? (
                        <p
                          key={index}
                          className="text-[14px] leading-[1.5] font-medium text-white/85"
                        >
                          {line}
                        </p>
                      ) : (
                        <div key={index} className="h-2" />
                      ),
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Expandable Volume & Shuffle/Repeat controls */}
          {showVolume && (
            <div className="mb-2 flex shrink-0 items-center justify-between gap-2 rounded-[8px] border border-[rgba(255,255,255,0.08)] bg-[#1A1B21]/90 px-2.5 py-1.5">
              <div className="flex items-center gap-1">
                <IconButton
                  label={t('spotify.shuffle')}
                  tooltip={t('spotify.shuffle')}
                  tooltipSide="top"
                  icon={Shuffle}
                  aria-pressed={shuffle}
                  onClick={() => setShuffle((v) => !v)}
                  className={cx(
                    'size-6 rounded-[6px] text-[#999BA8] hover:text-[#F4F4F6]',
                    shuffle && 'text-[#BC93FF]',
                  )}
                />
                <IconButton
                  label={t('spotify.repeat')}
                  tooltip={t('spotify.repeat')}
                  tooltipSide="top"
                  icon={Repeat}
                  aria-pressed={repeat}
                  onClick={() => setRepeat((v) => !v)}
                  className={cx(
                    'size-6 rounded-[6px] text-[#999BA8] hover:text-[#F4F4F6]',
                    repeat && 'text-[#BC93FF]',
                  )}
                />
              </div>
              <div className="flex flex-1 items-center gap-2 pl-2">
                <Volume2 aria-hidden="true" className="size-3.5 shrink-0 text-[#999BA8]" />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  aria-label={t('spotify.volume')}
                  value={volume}
                  onChange={(event) => updateVolume(event.target.valueAsNumber)}
                  className="h-1 w-full cursor-pointer accent-[#BC93FF]"
                />
              </div>
            </div>
          )}

          {/* Interactive Progress Bar with glitch-free rapid scrubbing */}
          <div className="flex shrink-0 items-center gap-2.5">
            <span className="w-8 shrink-0 text-[11px] text-[#999BA8] tabular-nums">
              {hasTimeline ? formatTime(activePos) : '--:--'}
            </span>
            <div className="group relative flex h-4 flex-1 items-center">
              <div className="h-[3px] w-full overflow-hidden rounded-full bg-[rgba(255,255,255,0.14)] transition-[height] duration-150 group-hover:h-[4px]">
                <div
                  style={{ width: `${progressPct}%` }}
                  className="h-full rounded-full bg-[#BC93FF]"
                />
              </div>
              {hasTimeline && (
                <span
                  aria-hidden="true"
                  style={{ left: `calc(${progressPct}% - 5px)` }}
                  className="pointer-events-none absolute size-2.5 rounded-full bg-[#BC93FF] shadow-[0_0_6px_rgba(188,147,255,0.6)] transition-transform duration-150 group-hover:scale-125"
                />
              )}
              <input
                type="range"
                min={0}
                max={activeDur || 1}
                step={0.5}
                disabled={!hasTimeline}
                aria-label={tr('Track progress')}
                value={activePos}
                onPointerDown={() => {
                  isScrubbingRef.current = true
                }}
                onChange={(event) => {
                  const next = event.target.valueAsNumber
                  setScrubPos(next)
                  if (currentTrack) {
                    setCurrentTime(next)
                    if (audioRef.current) audioRef.current.currentTime = next
                  }
                }}
                onPointerUp={(event) => {
                  const next = event.currentTarget.valueAsNumber
                  isScrubbingRef.current = false
                  setScrubPos(null)
                  commitSeek(next)
                }}
                onPointerCancel={() => {
                  isScrubbingRef.current = false
                  setScrubPos(null)
                }}
                onKeyUp={(event) => {
                  if (
                    event.key === 'ArrowLeft' ||
                    event.key === 'ArrowRight' ||
                    event.key === 'Home' ||
                    event.key === 'End'
                  ) {
                    const next = event.currentTarget.valueAsNumber
                    isScrubbingRef.current = false
                    setScrubPos(null)
                    commitSeek(next)
                  }
                }}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
              />
            </div>
            <span className="w-8 shrink-0 text-right text-[11px] text-[#999BA8] tabular-nums">
              {hasTimeline ? formatTime(activeDur) : '--:--'}
            </span>
          </div>
        </div>
      )}
    </section>
  )
}
