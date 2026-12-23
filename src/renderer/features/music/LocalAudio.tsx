import { useEffect, useRef } from 'react'
import { registerAudio, useMusicStore } from '../../state/musicStore'

/**
 * The one audio element of the application. The sidebar player and the mini player
 * are both only controls for it, so a local track can never play twice.
 */
export function LocalAudio() {
  const track = useMusicStore((state) => state.tracks[state.activeIndex] ?? null)
  const playing = useMusicStore((state) => state.playing)
  const volume = useMusicStore((state) => state.volume)
  const repeat = useMusicStore((state) => state.repeat)
  const ref = useRef<HTMLAudioElement>(null)

  useEffect(() => {
    registerAudio(ref.current)
    return () => registerAudio(null)
  }, [])

  useEffect(() => {
    if (ref.current) ref.current.volume = volume
  }, [volume])

  useEffect(() => {
    const audio = ref.current
    if (!audio || !track) return
    if (playing) void audio.play().catch(() => useMusicStore.getState().setPlaying(false))
    else audio.pause()
  }, [playing, track])

  return (
    <audio
      ref={ref}
      src={track?.dataUrl}
      loop={repeat}
      onTimeUpdate={(event) =>
        useMusicStore.setState({ currentTime: event.currentTarget.currentTime })
      }
      onLoadedMetadata={(event) =>
        useMusicStore.setState({ duration: event.currentTarget.duration })
      }
      onEnded={() => {
        if (!repeat) useMusicStore.getState().nextTrack()
      }}
    />
  )
}
