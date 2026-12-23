import type { OperationResult } from '@shared/types'
import { entryNameProblem } from '@shared/workspace-protocol'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { cx } from '../../components/ui/cx'
import { tr } from '../../i18n/tr'

interface NameInputProps {
  readonly label: string
  /** Empty for a new entry. */
  readonly initialName: string
  readonly onSubmit: (name: string) => Promise<OperationResult<unknown>>
  /** `restoreFocus` is false when the focus already moved elsewhere. */
  readonly onClose: (restoreFocus: boolean) => void
}

/** Inline name field of the tree: Enter confirms, Escape or leaving it cancels. */
export function NameInput({ label, initialName, onSubmit, onClose }: NameInputProps) {
  const [name, setName] = useState(initialName)
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const done = useRef(false)
  const problemId = useId()

  useEffect(() => {
    const input = inputRef.current
    if (!input) return
    input.focus()
    // Renaming keeps the extension unless the user wants to change it.
    const dot = initialName.lastIndexOf('.')
    input.setSelectionRange(0, dot > 0 ? dot : initialName.length)
  }, [initialName])

  const invalidName = name === '' ? null : entryNameProblem(name)
  const problem = failure ?? (invalidName === null ? null : tr(invalidName))

  const close = (restoreFocus: boolean) => {
    if (done.current) return
    done.current = true
    onClose(restoreFocus)
  }

  const submit = async () => {
    if (busy) return
    const invalid = entryNameProblem(name)
    if (invalid !== null) {
      setFailure(tr(invalid))
      return
    }
    setBusy(true)
    const result = await onSubmit(name)
    setBusy(false)
    if (result.ok) close(true)
    else setFailure(result.error.message)
  }

  const handleKeyDown = (event: KeyboardEvent) => {
    // The tree must not treat typing as navigation.
    event.stopPropagation()
    if (event.key === 'Enter') {
      event.preventDefault()
      void submit()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      close(true)
    }
  }

  return (
    <span className="relative min-w-0 flex-1" onClick={(event) => event.stopPropagation()}>
      <input
        ref={inputRef}
        value={name}
        readOnly={busy}
        aria-label={label}
        aria-invalid={problem !== null}
        aria-describedby={problem === null ? undefined : problemId}
        spellCheck={false}
        autoComplete="off"
        onChange={(event) => {
          setName(event.target.value)
          setFailure(null)
        }}
        onKeyDown={handleKeyDown}
        onContextMenu={(event) => event.stopPropagation()}
        onBlur={() => {
          if (!busy) close(false)
        }}
        className={cx(
          'bg-input text-body text-fg h-6 w-full min-w-0 rounded-xs border px-1',
          problem === null ? 'border-line-active' : 'border-error',
        )}
      />
      {problem !== null && (
        <span
          id={problemId}
          role="alert"
          className="z-popover bg-popover border-error text-label text-error shadow-popover absolute top-full right-0 left-0 rounded-xs border px-2 py-1"
        >
          {problem}
        </span>
      )}
    </span>
  )
}
