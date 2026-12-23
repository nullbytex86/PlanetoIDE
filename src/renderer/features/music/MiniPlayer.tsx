import type { MusicPlatformId } from '@shared/music'
import {
  ExternalLink,
  FolderPlus,
  Minimize2,
  Maximize2,
  Music,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { cx } from '../../components/ui/cx'
import { IconButton } from '../../components/ui/IconButton'
import { useT } from '../../i18n'
import { useMusicStore } from '../../state/musicStore'
import { tr } from '../../i18n/tr'

const PLATFORMS: readonly {
  readonly id: MusicPlatformId
  readonly name: string
  readonly note: string
}[] = [
  { id: 'spotify', name: 'Spotify', note: tr('Open Spotify Web / Desktop') },
  { id: 'larpify', name: 'Larpify', note: tr('Open Larpify') },
  { id: 'youtube-music', name: 'YouTube Music', note: tr('Open YouTube Music') },
  { id: 'apple-music', name: 'Apple Music', note: tr('Open Apple Music') },
  { id: 'soundcloud', name: 'SoundCloud', note: tr('Open SoundCloud') },
]

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00'
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

export function MiniPlayer() {
  const t = useT()
  const open = useMusicStore((state) => state.open)
  const compact = useMusicStore((state) => state.compact)
  const tracks = useMusicStore((state) => state.tracks)
  const activeIndex = useMusicStore((state) => state.activeIndex)
  const playing = useMusicStore((state) => state.playing)
  const volume = useMusicStore((state) => state.volume)
  const errorMessage = useMusicStore((state) => state.errorMessage)
  const setOpen = useMusicStore((state) => state.setOpen)
  const toggleCompact = useMusicStore((state) => state.toggleCompact)
  const setPlaying = useMusicStore((state) => state.setPlaying)
  const setVolume = useMusicStore((state) => state.setVolume)
  const selectTrack = useMusicStore((state) => state.selectTrack)
  const nextTrack = useMusicStore((state) => state.nextTrack)
  const prevTrack = useMusicStore((state) => state.prevTrack)
  const addLocalFiles = useMusicStore((state) => state.addLocalFiles)
  const openPlatform = useMusicStore((state) => state.openPlatform)

  const [tab, setTab] = useState<'local' | 'platforms'>('local')
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [pos, setPos] = useState({ right: 20, bottom: 44 })
  const audioRef = useRef<HTMLAudioElement>(null)
  const dragRef = useRef<{ startX: number; startY: number; right: number; bottom: number } | null>(
    null,
  )

  const currentTrack = tracks[activeIndex] ?? null

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    audio.volume = volume
  }, [volume])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio || !currentTrack) return
    if (playing) {
      void audio.play().catch(() => setPlaying(false))
    } else {
      audio.pause()
    }
  }, [playing, currentTrack, setPlaying])

  if (!open) return null

  return (
    <aside
      aria-label={t('music.title')}
      style={{ right: pos.right, bottom: pos.bottom }}
      className="z-popover border-line-strong bg-hud backdrop-blur-hud shadow-popover fixed flex w-80 flex-col rounded-lg border"
    >
      <audio
        ref={audioRef}
        src={currentTrack?.dataUrl}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
        onEnded={nextTrack}
      />

      <header
        onPointerDown={(event) => {
          if ((event.target as HTMLElement).closest('button')) return
          event.currentTarget.setPointerCapture(event.pointerId)
          dragRef.current = {
            startX: event.clientX,
            startY: event.clientY,
            right: pos.right,
            bottom: pos.bottom,
          }
        }}
        onPointerMove={(event) => {
          const d = dragRef.current
          if (!d) return
          setPos({
            right: Math.max(8, d.right - (event.clientX - d.startX)),
            bottom: Math.max(30, d.bottom - (event.clientY - d.startY)),
          })
        }}
        onPointerUp={() => {
          dragRef.current = null
        }}
        className="border-line flex cursor-grab items-center justify-between gap-2 border-b px-3 py-2 active:cursor-grabbing"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <Music aria-hidden="true" className="size-icon-sm text-accent-pink shrink-0" />
          <span className="text-label text-fg truncate font-semibold">{t('music.title')}</span>
        </div>
        <div className="flex shrink-0 items-center">
          <IconButton
            label={compact ? tr('Expand Mini Player') : tr('Collapse Mini Player')}
            icon={compact ? Maximize2 : Minimize2}
            onClick={toggleCompact}
            className="h-6 w-6"
          />
          <IconButton
            label={tr('Close Planeto Music')}
            icon={X}
            onClick={() => setOpen(false)}
            className="h-6 w-6"
          />
        </div>
      </header>

      {!compact && (
        <div className="border-line flex gap-1 border-b px-3 py-1.5">
          {(
            [
              ['local', t('music.local')],
              ['platforms', t('music.platforms')],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => setTab(id)}
              className={cx(
                'text-caption rounded-xs px-2 py-1 outline-none',
                tab === id ? 'bg-selected text-fg font-medium' : 'text-fg-secondary hover:text-fg',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {errorMessage && (
        <p role="alert" className="text-caption text-error px-3 pt-2">
          {errorMessage}
        </p>
      )}

      {tab === 'local' || compact ? (
        <div className="flex flex-col gap-2 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-body text-fg min-w-0 flex-1 truncate font-medium">
              {currentTrack ? currentTrack.title : tr('No local track loaded')}
            </p>
            <IconButton
              label={t('music.addFiles')}
              icon={FolderPlus}
              onClick={() => void addLocalFiles()}
              className="h-6 w-6"
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-caption text-fg-muted w-8 tabular-nums">
              {formatTime(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={duration || 1}
              step={0.5}
              aria-label={tr('Track progress')}
              value={currentTime}
              onChange={(event) => {
                const next = event.target.valueAsNumber
                setCurrentTime(next)
                if (audioRef.current) audioRef.current.currentTime = next
              }}
              className="min-w-0 flex-1"
            />
            <span className="text-caption text-fg-muted w-8 text-right tabular-nums">
              {formatTime(duration)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <IconButton label={tr('Previous track')} icon={SkipBack} onClick={prevTrack} />
              <button
                type="button"
                aria-label={playing ? tr('Pause music') : tr('Play music')}
                onClick={() => {
                  if (!currentTrack) void addLocalFiles()
                  else setPlaying(!playing)
                }}
                className="bg-accent-purple text-on-accent flex size-8 items-center justify-center rounded-full"
              >
                {playing ? (
                  <Pause aria-hidden="true" className="size-4" />
                ) : (
                  <Play aria-hidden="true" className="size-4" />
                )}
              </button>
              <IconButton label={tr('Next track')} icon={SkipForward} onClick={nextTrack} />
            </div>

            <div className="flex items-center gap-1.5">
              <Volume2 aria-hidden="true" className="size-3.5 text-fg-secondary" />
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                aria-label={tr('Music volume')}
                value={volume}
                onChange={(event) => setVolume(event.target.valueAsNumber)}
                className="w-16"
              />
            </div>
          </div>

          {!compact && tracks.length > 0 && (
            <ul className="border-line max-h-28 overflow-auto border-t pt-1.5">
              {tracks.map((tr, idx) => (
                <li key={tr.id}>
                  <button
                    type="button"
                    onClick={() => selectTrack(idx)}
                    className={cx(
                      'text-caption w-full truncate rounded-xs px-2 py-1 text-left',
                      idx === activeIndex
                        ? 'bg-accent-fill text-fg font-medium'
                        : 'text-fg-secondary hover:bg-hover hover:text-fg',
                    )}
                  >
                    {tr.title}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-1.5 p-3">
          {PLATFORMS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => void openPlatform(p.id)}
              className="border-line bg-card hover:bg-hover flex items-center justify-between gap-2 rounded-sm border px-2.5 py-2 text-left"
            >
              <div>
                <p className="text-label text-fg font-medium">{p.name}</p>
                <p className="text-caption text-fg-secondary">{p.note}</p>
              </div>
              <ExternalLink aria-hidden="true" className="size-3.5 text-fg-secondary shrink-0" />
            </button>
          ))}
        </div>
      )}
    </aside>
  )
}
