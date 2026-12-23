/** Plain-text search over the bundled demo project, in memory. */
import type { EditorDocument, FileTreeNode, WorkspacePath } from '@shared/types'
import { CaseSensitive, Search } from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Badge } from '../../components/ui/Badge'
import { IconButton } from '../../components/ui/IconButton'
import { workspaceService } from '../../mocks/workspace'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { FileSection, moveBetweenResults, plural, ResultRow } from './results'
import { searchDocuments } from './search'
import { useOpenResult } from './useOpenResult'
import { tr } from '../../i18n/tr'

function textPaths(nodes: readonly FileTreeNode[]): WorkspacePath[] {
  return nodes.flatMap((node) => {
    if (node.kind === 'directory') return textPaths(node.children)
    return node.languageId === null ? [] : [node.path]
  })
}

/** Every text file of the demo, with open documents replacing the stored content. */
function useDemoDocuments(): readonly EditorDocument[] | null {
  const tree = useWorkspaceStore((state) => state.tree)
  const openDocuments = useWorkspaceStore((state) => state.openDocuments)
  const [stored, setStored] = useState<readonly EditorDocument[] | null>(null)

  useEffect(() => {
    let current = true
    const paths = textPaths(tree)
    if (paths.length === 0) return
    void Promise.all(paths.map((path) => workspaceService.readDocument(path))).then((results) => {
      if (current) setStored(results.flatMap((result) => (result.ok ? [result.value] : [])))
    })
    return () => {
      current = false
    }
  }, [tree])

  return useMemo(
    () =>
      stored &&
      stored.map(
        (document) => openDocuments.find((open) => open.path === document.path) ?? document,
      ),
    [stored, openDocuments],
  )
}

export function DemoSearch({
  onResultOpened,
}: {
  readonly onResultOpened?: (path: WorkspacePath) => void
}) {
  const documents = useDemoDocuments()
  const { current, openError, open } = useOpenResult(onResultOpened)
  const [query, setQuery] = useState('')
  const [matchCase, setMatchCase] = useState(false)
  const deferredQuery = useDeferredValue(query)

  const results = useMemo(
    () => searchDocuments(documents ?? [], deferredQuery, matchCase),
    [documents, deferredQuery, matchCase],
  )

  const summary = !documents
    ? tr('Loading project...')
    : deferredQuery === ''
      ? tr('Type to search the demo project.')
      : results.total === 0
        ? tr('No results.')
        : tr(
            '{0} in {1}{2}',
            plural(results.total, 'result'),
            plural(results.files.length, 'file'),
            results.truncated ? tr(' (first matches only)') : '',
          )

  return (
    <div
      role="search"
      aria-label={tr('Search in project')}
      onKeyDown={moveBetweenResults}
      className="flex h-full min-h-0 w-full flex-col"
    >
      <div className="flex shrink-0 flex-col gap-2 px-3 pt-3 pb-2">
        <div className="border-line-control bg-input focus-within:border-line-active flex items-center gap-1.5 rounded-sm border pl-2">
          <Search aria-hidden="true" className="size-icon-sm text-fg-muted shrink-0" />
          <input
            type="search"
            value={query}
            aria-label={tr('Search text')}
            placeholder={tr('Search')}
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Escape' || query === '') return
              event.preventDefault()
              setQuery('')
            }}
            className="h-control text-body text-fg placeholder:text-fg-muted w-full min-w-0 bg-transparent"
          />
          <IconButton
            label={tr('Match case')}
            icon={CaseSensitive}
            aria-pressed={matchCase}
            onClick={() => setMatchCase((value) => !value)}
            className="aria-pressed:bg-accent-fill"
          />
        </div>
        <div className="flex items-center gap-2 px-1">
          <p role="status" className="text-label text-fg-secondary min-w-0 flex-1">
            {summary}
          </p>
          <Badge kind="Demo" title={tr('Searches the bundled demo project')} />
        </div>
        {openError && (
          <p role="alert" className="text-label text-error px-1">
            {openError}
          </p>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-2 pb-2">
        {results.files.map((file) => (
          <FileSection key={file.path} path={file.path} count={file.matches.length}>
            {file.matches.map(({ range, before, text, after }) => {
              const key = `${file.path}:${range.start.line}:${range.start.column}`
              return (
                <ResultRow
                  key={key}
                  label={file.name}
                  line={range.start.line}
                  before={before}
                  text={text}
                  after={after}
                  isCurrent={key === current}
                  onOpen={() => void open(file.path, range, key)}
                />
              )
            })}
          </FileSection>
        ))}
      </div>
    </div>
  )
}
