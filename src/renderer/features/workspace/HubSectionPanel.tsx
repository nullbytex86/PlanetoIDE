import type { HubSectionId, WorkspacePath } from '@shared/types'
import { Brain, Music, Zap } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { Badge } from '../../components/ui/Badge'
import { ExplorerPanel } from '../explorer/ExplorerPanel'
import { DEMO_MEMORIES, DEMO_PALETTES, DEMO_TRIGGERS } from './hubContent'
import { tr } from '../../i18n/tr'

function DemoSection({
  title,
  note,
  children,
}: {
  readonly title: string
  readonly note: string
  readonly children: ReactNode
}) {
  const titleId = useId()
  return (
    <section
      aria-labelledby={titleId}
      tabIndex={0}
      className="focus-visible:shadow-focus-inset flex h-full min-h-0 w-full flex-col gap-2 overflow-auto p-3 outline-none"
    >
      <div className="flex shrink-0 items-center gap-2 px-1">
        <h3 id={titleId} className="text-label text-fg-muted min-w-0 flex-1 truncate">
          {title}
        </h3>
        <Badge kind="Demo" />
      </div>
      <p className="text-label text-fg-secondary shrink-0 px-1">{note}</p>
      {children}
    </section>
  )
}

const CARD = 'border-line bg-card shadow-card flex shrink-0 flex-col gap-2 rounded-md border p-3'

function Palettes() {
  return (
    <DemoSection
      title={tr('Palettes & Assets')}
      note={tr('Sample palettes. They are not applied to files.')}
    >
      <ul className="flex shrink-0 flex-col gap-2">
        {DEMO_PALETTES.map((palette) => (
          <li key={palette.name} className={CARD}>
            <p className="text-body font-semibold">{palette.name}</p>
            <ul aria-label={tr('{0} colors', palette.name)} className="flex flex-wrap gap-1.5">
              {palette.colors.map(({ name, value }) => (
                <li key={name}>
                  <span
                    role="img"
                    aria-label={name}
                    title={name}
                    style={{ background: value }}
                    className="border-line block size-6 rounded-xs border"
                  />
                </li>
              ))}
            </ul>
          </li>
        ))}
        <li className={CARD}>
          <p className="text-body flex items-center gap-2">
            <Music aria-hidden="true" className="size-icon-md text-accent-pink shrink-0" />
            <span className="truncate">audio_loop.mp3</span>
          </p>
          <p className="text-label text-fg-secondary">
            {tr('Placeholder asset, no audio to play.')}
          </p>
        </li>
      </ul>
    </DemoSection>
  )
}

function Memories() {
  return (
    <DemoSection
      title={tr('AI Memories')}
      note={tr('Example notes. No AI has stored or reads them.')}
    >
      <ul className="flex shrink-0 flex-col gap-2">
        {DEMO_MEMORIES.map((memory) => (
          <li key={memory.title} className={CARD}>
            <p className="text-body flex items-center gap-2 font-semibold">
              <Brain aria-hidden="true" className="size-icon-md text-accent-purple shrink-0" />
              <span className="min-w-0">{memory.title}</span>
            </p>
            <p className="text-label text-fg-secondary">{memory.body}</p>
          </li>
        ))}
      </ul>
    </DemoSection>
  )
}

function Triggers() {
  return (
    <DemoSection title={tr('Triggers')} note={tr('Example automations. None of them runs.')}>
      <ul className="flex shrink-0 flex-col gap-2">
        {DEMO_TRIGGERS.map((trigger) => (
          <li key={trigger.title} className={CARD}>
            <p className="text-body flex items-center gap-2 font-semibold">
              <Zap aria-hidden="true" className="size-icon-md text-accent-yellow shrink-0" />
              <span className="min-w-0">{trigger.title}</span>
            </p>
            <p className="text-label text-fg-secondary">{trigger.body}</p>
            <p className="text-label text-fg-muted">{tr('Inactive')}</p>
          </li>
        ))}
      </ul>
    </DemoSection>
  )
}

export interface HubSectionPanelProps {
  /** `prompts` belongs to the AI module and renders nothing here. */
  readonly section: HubSectionId
  /** Passed to the explorer of the `files` section. */
  readonly onFileOpened?: (path: WorkspacePath) => void
}

export function HubSectionPanel({ section, onFileOpened }: HubSectionPanelProps) {
  switch (section) {
    case 'files':
      return <ExplorerPanel onFileOpened={onFileOpened} />
    case 'palettes':
      return <Palettes />
    case 'memories':
      return <Memories />
    case 'triggers':
      return <Triggers />
    case 'prompts':
      return null
  }
}
