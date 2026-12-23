/**
 * Placeholder of the music player under the preview: only the track title, marked `Demo`. There is
 * no audio and there are no controls until the player exists.
 */
import { Music } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { tr } from '../../i18n/tr'

const TRACK = 'Lo-Fi Coding Beats - 72 BPM'

export function PlayerBar() {
  return (
    <div
      role="group"
      aria-label={tr('Music player (Demo)')}
      title={tr('Demo: there is no audio yet')}
      className="border-line bg-hud backdrop-blur-hud m-1 flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2"
    >
      <Music aria-hidden="true" className="size-icon-sm text-accent-pink shrink-0" />
      <span className="text-label text-fg-secondary min-w-0 flex-1 truncate">{TRACK}</span>
      <Badge kind="Demo" />
    </div>
  )
}
