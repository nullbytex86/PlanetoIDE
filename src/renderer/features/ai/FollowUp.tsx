import { SendHorizontal } from 'lucide-react'
import { useState } from 'react'
import { cx } from '../../components/ui/cx'
import { useAiStore } from '../../state/aiStore'
import { tr } from '../../i18n/tr'

/** Short follow-up below the stream. Keeps its own text, apart from the prompt field. */
export function FollowUp() {
  const [text, setText] = useState('')
  const running = useAiStore((state) => state.running)
  const send = useAiStore((state) => state.send)
  const hasModel = useAiStore((state) => state.selectedModelId !== null)
  const unavailable = useAiStore((state) => state.availability.state === 'unavailable')
  const ready = text.trim() !== '' && !running && hasModel && !unavailable

  return (
    <form
      className="flex items-center gap-1"
      onSubmit={(event) => {
        event.preventDefault()
        // While a response runs the text stays in the field.
        if (!ready) return
        setText('')
        void send(text)
      }}
    >
      <input
        type="text"
        value={text}
        aria-label={tr('Follow-up message')}
        placeholder={tr('Send a message...')}
        onChange={(event) => setText(event.target.value)}
        className="h-control border-line-control bg-input text-label text-fg placeholder:text-fg-secondary min-w-0 flex-1 rounded-sm border px-2"
      />
      <button
        type="submit"
        aria-label={tr('Send message')}
        aria-disabled={!ready}
        title={running ? tr('Wait for the response to finish') : tr('Send (Enter)')}
        className={cx(
          'size-control flex shrink-0 items-center justify-center rounded-sm',
          ready ? 'bg-accent-purple text-on-accent' : 'bg-control text-fg-secondary cursor-default',
        )}
      >
        <SendHorizontal aria-hidden="true" className="size-icon-sm" />
      </button>
    </form>
  )
}
