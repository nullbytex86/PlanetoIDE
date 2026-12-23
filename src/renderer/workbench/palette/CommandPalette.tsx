/** Files without a prefix, commands after `>`. */
import { MAX_LISTED_FILES } from '@shared/search'
import type { FileTreeNode, WorkspacePath } from '@shared/types'
import { useEffect, useId, useMemo, useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { cx } from '../../components/ui/cx'
import { Modal } from '../../components/ui/Modal'
import { planeto } from '../../services/planeto'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { COMMANDS, isHidden } from '../commands/registry'
import { reportFailure, useShellStore } from '../commands/shellStore'
import { revealEditor } from '../integration/navigation'
import { rank } from './match'
import { tr } from '../../i18n/tr'

interface Result {
  readonly key: string
  readonly label: string
  readonly detail?: string
  /** `null`: it can be chosen. */
  readonly reason: string | null
  readonly run: () => void
}

interface Files {
  readonly workspaceId: string
  readonly paths: readonly WorkspacePath[]
  readonly isTruncated: boolean
  readonly error: string | null
}

export function filePaths(nodes: readonly FileTreeNode[]): WorkspacePath[] {
  return nodes.flatMap((node) => (node.kind === 'file' ? [node.path] : filePaths(node.children)))
}

/** The files of the open folder, read when the palette opens; the demo comes from its tree. */
function useFiles(): Files | null {
  const project = useWorkspaceStore((state) => state.project)
  const tree = useWorkspaceStore((state) => state.tree)
  const [listed, setListed] = useState<Files | null>(null)
  const liveId = project?.source === 'live' ? project.id : null

  useEffect(() => {
    if (liveId === null) return
    let current = true
    const fail = (error: string) =>
      setListed({ workspaceId: liveId, paths: [], isTruncated: false, error })
    const list = planeto.search?.listFiles(liveId)
    if (!list) return
    list
      .then((result) => {
        if (!current) return
        if (result.ok) setListed({ workspaceId: liveId, ...result.value, error: null })
        else fail(result.error.message)
      })
      .catch(() => {
        if (current) fail(tr('The files could not be listed.'))
      })
    return () => {
      current = false
    }
  }, [liveId])

  const demo = useMemo(() => filePaths(tree), [tree])
  if (liveId === null) {
    return { workspaceId: project?.id ?? '', paths: demo, isTruncated: false, error: null }
  }
  return listed?.workspaceId === liveId ? listed : null
}

async function openPath(path: WorkspacePath): Promise<void> {
  revealEditor()
  const opened = reportFailure(await useWorkspaceStore.getState().openDocument(path))
  if (!opened) return
  // After the tab has rendered, so that keyboard users land on the file they chose.
  requestAnimationFrame(() => {
    document.querySelector<HTMLElement>('#flow-canvas [role="tab"][aria-selected="true"]')?.focus()
  })
}

function fileResults(files: Files | null, query: string): Result[] {
  return rank(files?.paths ?? [], query, (path) => path).map((path) => {
    const slash = path.lastIndexOf('/')
    return {
      key: path,
      label: path.slice(slash + 1),
      detail: slash < 0 ? undefined : path.slice(0, slash),
      reason: null,
      run: () => void openPath(path),
    }
  })
}

function commandResults(query: string): Result[] {
  const commands = COMMANDS.filter(
    (command) => command.id !== 'view.commandPalette' && !isHidden(command.id),
  )
  return rank(commands, query, (command) => `${tr(command.category)}: ${command.title}`).map(
    (command) => {
      const reason = command.unavailableReason()
      return {
        key: command.id,
        label: `${tr(command.category)}: ${command.title}`,
        detail: reason ?? command.shortcut,
        reason,
        run: () => void command.run(),
      }
    },
  )
}

function Palette({ query }: { readonly query: string }) {
  const setQuery = useShellStore((state) => state.setPaletteQuery)
  const close = useShellStore((state) => state.closePalette)
  const files = useFiles()
  const [selected, setSelected] = useState({ query, index: 0 })
  const id = useId()
  const listId = `${id}-list`

  const commandMode = query.startsWith('>')
  const results = commandMode ? commandResults(query.slice(1).trim()) : fileResults(files, query)
  // A new query starts at the first result again.
  const index = selected.query === query ? Math.min(selected.index, results.length - 1) : 0
  const optionId = (at: number) => `${id}-option-${at}`

  const choose = (result: Result | undefined) => {
    if (!result || result.reason !== null) return
    // Closed and focus restored before the command runs: it has to act where the user was.
    flushSync(close)
    result.run()
  }

  const move = (next: number) => {
    setSelected({ query, index: next })
    document.getElementById(optionId(next))?.scrollIntoView({ block: 'nearest' })
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    const count = results.length
    if (event.key === 'ArrowDown' && count > 0) move((index + 1) % count)
    else if (event.key === 'ArrowUp' && count > 0) move((index - 1 + count) % count)
    else if (event.key === 'Enter') choose(results[index])
    else return
    event.preventDefault()
  }

  const message =
    !commandMode && files === null
      ? tr('Listing files...')
      : !commandMode && files?.error
        ? files.error
        : results.length === 0
          ? tr('No results')
          : null

  return (
    <Modal
      label={commandMode ? tr('Command Palette') : tr('Go to File')}
      onClose={close}
      className="mx-auto mt-12 mb-auto w-[min(36rem,calc(100vw-2rem))]"
    >
      <div className="border-line border-b p-2">
        <input
          data-autofocus
          type="text"
          role="combobox"
          aria-label={tr('Search files and commands')}
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={results.length > 0 ? optionId(index) : undefined}
          value={query}
          placeholder={tr('Search files, or type > for commands')}
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={handleKeyDown}
          className="h-row border-line-control bg-input text-body text-fg placeholder:text-fg-muted w-full rounded-sm border px-2.5"
        />
      </div>
      <ul
        id={listId}
        role="listbox"
        aria-label={commandMode ? tr('Commands') : tr('Files')}
        className="max-h-[min(24rem,60vh)] overflow-y-auto p-1"
      >
        {results.map((result, at) => (
          <li
            key={result.key}
            id={optionId(at)}
            role="option"
            aria-selected={at === index}
            aria-disabled={result.reason !== null || undefined}
            // Keeps the focus in the search field.
            onMouseDown={(event) => event.preventDefault()}
            onPointerMove={() => setSelected({ query, index: at })}
            onClick={() => choose(result)}
            className={cx(
              'h-row text-body flex cursor-pointer items-center gap-2 rounded-sm px-2',
              at === index && 'bg-selected',
              result.reason !== null && 'text-fg-muted cursor-default',
            )}
          >
            <span className="shrink-0 truncate">{result.label}</span>
            <span className="text-label text-fg-secondary min-w-0 flex-1 truncate text-right">
              {result.detail}
            </span>
          </li>
        ))}
      </ul>
      <p role="status" className="text-label text-fg-secondary px-3 empty:hidden">
        {message}
      </p>
      {!commandMode && files?.isTruncated && (
        <p className="border-line text-label text-fg-secondary border-t px-3 py-1.5">
          {tr('Showing the first')} {MAX_LISTED_FILES.toLocaleString('en-US')} {tr('files')}
        </p>
      )}
    </Modal>
  )
}

export function CommandPalette() {
  const query = useShellStore((state) => state.paletteQuery)
  return query === null ? null : <Palette query={query} />
}
