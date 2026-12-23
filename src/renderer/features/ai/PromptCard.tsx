import { AI_WORK_MODES, type AiWorkMode } from '@shared/ai'
import { ArrowUp, History, Layers, Square, X } from 'lucide-react'
import { useEffect, useId, type RefObject } from 'react'
import { cx } from '../../components/ui/cx'
import { useAiProvidersStore } from '../../state/aiProvidersStore'
import { useAiStore } from '../../state/aiStore'
import { ContextOptions } from './controls'
import { HistoryMenu } from './HistoryMenu'
import { Popover } from './Popover'
import { tr } from '../../i18n/tr'

export function PromptCard({ input }: { readonly input: RefObject<HTMLTextAreaElement | null> }) {
  const draft = useAiStore((state) => state.draft)
  const setDraft = useAiStore((state) => state.setDraft)
  const running = useAiStore((state) => state.running)
  const send = useAiStore((state) => state.send)
  const stop = useAiStore((state) => state.stop)
  const availability = useAiStore((state) => state.availability)
  const hasModel = useAiStore((state) => state.selectedModelId !== null)
  const contextCount = useAiStore((state) => state.selectedContextIds.length)
  const attachedChips = useAiStore((state) => state.attachedChips)
  const removeChip = useAiStore((state) => state.removeChip)
  const workMode = useAiProvidersStore((state) => state.workMode)
  const setWorkMode = useAiProvidersStore((state) => state.setWorkMode)
  const headingId = useId()

  // Only requests made while mounted move the focus.
  useEffect(
    () =>
      useAiStore.subscribe((state, previous) => {
        if (state.focusRequest === previous.focusRequest) return
        // After the shell has shown the panel: a hidden field cannot take focus.
        requestAnimationFrame(() => input.current?.focus())
      }),
    [input],
  )

  const unavailable = availability.state === 'unavailable'
  const ready = draft.trim() !== '' && hasModel && !unavailable

  return (
    <section aria-labelledby={headingId} className="prompt-card flex flex-col gap-1.5 p-2">
      <div className="flex items-center justify-between gap-1">
        <h3 id={headingId} className="text-body font-semibold">
          {tr('What are we vibing on today?')}
        </h3>
        <div role="group" aria-label={tr('AI work mode')} className="flex shrink-0 gap-0.5">
          {AI_WORK_MODES.map((mode: AiWorkMode) => (
            <button
              key={mode}
              type="button"
              aria-pressed={workMode === mode}
              onClick={() => setWorkMode(mode)}
              className={cx(
                'text-caption rounded-xs px-1.5 py-0.5 uppercase outline-none',
                workMode === mode
                  ? 'bg-accent-fill text-fg font-semibold'
                  : 'text-fg-muted hover:text-fg',
              )}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>
      {attachedChips.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {attachedChips.map((chip) => (
            <span
              key={chip.id}
              title={chip.detail}
              className="border-line-active bg-accent-fill text-caption text-fg inline-flex max-w-full items-center gap-1 rounded-sm border px-1.5 py-0.5"
            >
              <span className="truncate">{chip.label}</span>
              <button
                type="button"
                aria-label={tr('Remove context {0}', chip.label)}
                onClick={() => removeChip(chip.id)}
                className="hover:text-accent-pink shrink-0 outline-none"
              >
                <X aria-hidden="true" className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <textarea
        ref={input}
        rows={3}
        value={draft}
        aria-label={tr('Prompt')}
        aria-keyshortcuts="Control+Enter"
        placeholder={tr('Describe what to build. Ctrl+Enter sends.')}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return
          if (event.nativeEvent.isComposing) return
          event.preventDefault()
          void send(draft)
        }}
        className="text-body text-fg placeholder:text-fg-secondary block max-h-40 min-h-15 w-full resize-none bg-transparent outline-none [field-sizing:content]"
      />

      {/* Positioned, so that the popovers take the width of the card instead of their button. */}
      <div className="relative flex flex-wrap items-center gap-1">
        <Popover label={tr('Prompt History')} icon={History} fill>
          {(close) => <HistoryMenu close={close} />}
        </Popover>
        <Popover label={tr('Context')} icon={Layers} count={contextCount} fill>
          {() => <ContextOptions />}
        </Popover>
        {/* `aria-disabled` keeps the focus on the button when a response ends. */}
        <button
          type="button"
          aria-label={running ? tr('Stop response') : tr('Send prompt')}
          aria-disabled={!running && !ready}
          title={running ? tr('Stop') : unavailable ? availability.reason : tr('Send (Ctrl+Enter)')}
          onClick={() => {
            if (running) stop()
            else if (ready) void send(draft)
          }}
          className={cx(
            'size-control ml-auto flex shrink-0 items-center justify-center rounded-full',
            running || ready
              ? 'bg-accent-purple text-on-accent'
              : 'bg-control text-fg-secondary cursor-default',
          )}
        >
          {running ? (
            <Square aria-hidden="true" className="size-icon-sm" />
          ) : (
            <ArrowUp aria-hidden="true" className="size-icon-md" />
          )}
        </button>
      </div>
    </section>
  )
}
