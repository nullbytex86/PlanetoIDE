import { Eraser } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent, MouseEvent } from 'react'
import { IconButton } from '../../components/ui/IconButton'
import { createDemoTerminalService, DEMO_PROMPT } from '../../mocks/terminal'
import { appendOutput, EMPTY_BUFFER } from './buffer'
import { tr } from '../../i18n/tr'

const service = createDemoTerminalService()
/** The demo has no PTY, so the size is never used to lay anything out. */
const INITIAL_SIZE = { cols: 80, rows: 24 }
const HISTORY_LIMIT = 100
const MAX_INPUT_LENGTH = 500

export function DemoTerminalView({ active }: { readonly active: boolean }) {
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [output, setOutput] = useState(EMPTY_BUFFER)
  const [input, setInput] = useState('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const history = useRef<string[]>([])
  /** Position while browsing the history; `history.length` means the line being typed. */
  const cursor = useRef(0)
  const draft = useRef('')

  useEffect(() => {
    let disposed = false
    let id: string | null = null
    let unsubscribe: (() => void) | null = null

    void service.createSession(INITIAL_SIZE).then((result) => {
      if (!result.ok) {
        if (!disposed) setErrorMessage(result.error.message)
        return
      }
      if (disposed) {
        void service.closeSession(result.value.id)
        return
      }
      id = result.value.id
      setOutput(EMPTY_BUFFER)
      setSessionId(id)
      unsubscribe = service.onData(id, (data) => setOutput((buffer) => appendOutput(buffer, data)))
    })

    return () => {
      disposed = true
      unsubscribe?.()
      if (id !== null) void service.closeSession(id)
    }
  }, [])

  // A hidden panel has no scroll height, so this also runs when the tab becomes visible again.
  useLayoutEffect(() => {
    const element = scrollRef.current
    if (active && element) element.scrollTop = element.scrollHeight
  }, [active, output])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (sessionId === null) return
    const line = input
    if (line.trim() && history.current.at(-1) !== line) {
      history.current = [...history.current, line].slice(-HISTORY_LIMIT)
    }
    cursor.current = history.current.length
    draft.current = ''
    setInput('')
    void service.write(sessionId, `${line}\r`).then((result) => {
      setErrorMessage(result.ok ? null : result.error.message)
    })
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()
    const entries = history.current
    const next = cursor.current + (event.key === 'ArrowUp' ? -1 : 1)
    if (next < 0 || next > entries.length) return
    if (cursor.current === entries.length) draft.current = input
    cursor.current = next
    setInput(entries[next] ?? draft.current)
  }

  const clear = () => {
    setOutput((buffer) => ({ ...buffer, lines: [] }))
    inputRef.current?.focus()
  }

  // Clicking the blank area focuses the prompt, unless the user is selecting text.
  const focusInput = (event: MouseEvent) => {
    if (event.target !== event.currentTarget) return
    if (window.getSelection()?.isCollapsed === false) return
    inputRef.current?.focus()
  }

  return (
    <div className="bg-terminal flex h-full min-h-0 flex-col font-mono">
      {/* Short windows: a lower toolbar and tighter lines keep six rows at the automatic height. */}
      <div className="h-control text-label short:h-6 flex shrink-0 items-center gap-2 pr-1 pl-3">
        <span className="text-accent-purple-soft shrink-0 font-medium">
          {tr('Terminal · Demo')}
        </span>
        <span className="text-fg-muted min-w-0 flex-1 truncate">
          {service.availability.state !== 'available' && service.availability.reason}
        </span>
        <IconButton
          label={tr('Clear terminal')}
          icon={Eraser}
          onClick={clear}
          className="short:h-6"
        />
      </div>

      <div
        ref={scrollRef}
        onClick={focusInput}
        className="text-body short:leading-4.5 short:pb-0.5 min-h-0 flex-1 cursor-text overflow-auto px-3 pb-2"
      >
        <div
          role="log"
          aria-label={tr('Demo terminal output')}
          className="text-fg wrap-break-word whitespace-pre-wrap select-text"
        >
          {output.lines.map((line) => (
            <div
              key={line.id}
              className={line.text.startsWith(DEMO_PROMPT) ? 'text-accent-cyan' : undefined}
            >
              {line.text || ' '}
            </div>
          ))}
        </div>

        {errorMessage !== null && (
          <p role="alert" className="text-error">
            {errorMessage}
          </p>
        )}

        <form
          onSubmit={submit}
          className="focus-within:shadow-focus-inset flex items-center gap-2 rounded-xs"
        >
          <span aria-hidden="true" className="text-accent-green shrink-0">
            {DEMO_PROMPT}
          </span>
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={handleKeyDown}
            maxLength={MAX_INPUT_LENGTH}
            disabled={sessionId === null}
            aria-label={tr('Demo terminal input')}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            className="text-fg min-w-0 flex-1 border-0 bg-transparent p-0 font-mono outline-none"
          />
        </form>
      </div>
    </div>
  )
}
