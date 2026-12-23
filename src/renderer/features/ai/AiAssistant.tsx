import { Maximize2, Minimize2, X } from 'lucide-react'
import { useId, useRef } from 'react'
import { Badge } from '../../components/ui/Badge'
import { IconButton } from '../../components/ui/IconButton'
import { useAiStore } from '../../state/aiStore'
import { FollowUp } from './FollowUp'
import { PromptCard } from './PromptCard'
import { ProviderSection } from './ProviderSection'
import { ThoughtStream } from './ThoughtStream'
import { tr } from '../../i18n/tr'

export interface AiAssistantProps {
  /** The AI Focus mode is on. */
  readonly isFocused: boolean
  readonly onToggleFocus: () => void
  readonly onClose: () => void
}

/** The right column assistant. It does not scroll by itself: the shell does. */
export function AiAssistant({ isFocused, onToggleFocus, onClose }: AiAssistantProps) {
  const availability = useAiStore((state) => state.availability)
  const hasConversation = useAiStore((state) => state.lastPrompt !== null)
  const prompt = useRef<HTMLTextAreaElement>(null)
  const headingId = useId()

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-2">
      <header className="flex items-center gap-1">
        <h2 id={headingId} className="text-body min-w-0 truncate font-semibold">
          {tr('AI Co-pilot / Assistant')}
        </h2>
        {availability.state !== 'available' && <Badge kind="Demo" title={availability.reason} />}
        <span className="ml-auto flex shrink-0">
          <IconButton
            label={isFocused ? tr('Exit AI Focus') : tr('Enter AI Focus')}
            icon={isFocused ? Minimize2 : Maximize2}
            onClick={onToggleFocus}
            className="h-6 w-6"
          />
          <IconButton
            label={tr('Close AI assistant')}
            icon={X}
            onClick={onClose}
            className="h-6 w-6"
          />
        </span>
      </header>

      <ProviderSection />
      <PromptCard input={prompt} />
      <ThoughtStream onRetry={() => prompt.current?.focus()} />
      {hasConversation && <FollowUp />}
    </section>
  )
}
