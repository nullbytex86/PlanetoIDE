import { tr } from '../../i18n/tr'
/** Static colour swatches and waveform miniatures shown inside the demo code. Not interactive. */

const SWATCHES = ['bg-accent-pink', 'bg-accent-purple', 'bg-accent-blue', 'bg-accent-cyan']

const WAVEFORMS = [
  {
    id: 'pulse',
    color: 'text-accent-purple',
    path: 'M2 13h4l2-4 2 8 2-12 2 16 2-18 2 20 2-17 2 14 2-11 2 8 2-6 2 4 2-2h4',
  },
  {
    id: 'sine',
    color: 'text-accent-cyan',
    path: 'M2 13C6 3 12 3 17 13S28 23 33 13 44 4 54 11M2 17C9 25 15 6 24 9s14 14 30 3',
  },
]

export function DemoAssets() {
  return (
    <div className="flex h-6.5 items-center gap-2 font-sans">
      <div role="img" aria-label={tr('Demo colour palette, static preview')} className="flex gap-1">
        {SWATCHES.map((color) => (
          <span key={color} className={`${color} size-6.5 rounded-xs`} />
        ))}
      </div>
      <div role="img" aria-label={tr('Demo waveforms, static preview')} className="flex gap-1">
        {WAVEFORMS.map((wave) => (
          <svg
            key={wave.id}
            viewBox="0 0 56 26"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.25"
            aria-hidden="true"
            className={`${wave.color} border-line bg-elevated h-6.5 w-14 rounded-xs border`}
          >
            <path d={wave.path} />
          </svg>
        ))}
      </div>
      <span className="text-fg-secondary text-caption">Demo</span>
    </div>
  )
}
