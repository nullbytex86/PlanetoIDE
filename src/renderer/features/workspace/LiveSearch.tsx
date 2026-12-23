/** Search and replace in the files of an open folder, done by main. */
import { SEARCH_IGNORED_DIRECTORIES, SEARCH_LIMITS, type SearchFileResult } from '@shared/search'
import type { WorkspacePath } from '@shared/types'
import { CaseSensitive, Regex, Replace, Search, WholeWord, X } from 'lucide-react'
import { memo, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { cx } from '../../components/ui/cx'
import { IconButton } from '../../components/ui/IconButton'
import { planeto } from '../../services/planeto'
import { isListed, planReplace, useSearchStore, type SearchState } from '../../state/searchStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { ReplaceDialog } from './ReplaceDialog'
import { FileSection, moveBetweenResults, plural, ResultRow } from './results'
import { useOpenResult } from './useOpenResult'
import { tr } from '../../i18n/tr'

const FIELD =
  'border-line-control bg-input focus-within:border-line-active has-[input:focus-visible]:outline-focus flex items-center has-[input:focus-visible]:outline-2 gap-1 rounded-sm border pl-2'
const INPUT =
  'h-control text-body text-fg placeholder:text-fg-muted w-full min-w-0 bg-transparent focus-visible:outline-none'
const TOGGLE = 'aria-pressed:bg-accent-fill'

type OpenMatch = ReturnType<typeof useOpenResult>['open']

const LiveFile = memo(
  function LiveFile({
    file,
    isUnsaved,
    current,
    onOpen,
  }: {
    readonly file: SearchFileResult
    readonly isUnsaved: boolean
    /** The selected result, only when it is in this file. */
    readonly current: string | null
    readonly onOpen: OpenMatch
  }) {
    const notes = [
      isUnsaved ? tr('Unsaved edits not searched') : '',
      file.isTruncated ? tr('Results are limited') : '',
    ].filter(Boolean)
    return (
      <FileSection path={file.path} count={file.matches.length} note={notes.join('. ')}>
        {file.matches.map(({ range, preview, previewStart, previewEnd }) => {
          const key = `${file.path}:${range.start.line}:${range.start.column}`
          return (
            <ResultRow
              key={key}
              label={file.path}
              line={range.start.line}
              before={preview.slice(0, previewStart).trimStart()}
              text={preview.slice(previewStart, previewEnd)}
              after={preview.slice(previewEnd)}
              isCurrent={key === current}
              onOpen={() => void onOpen(file.path, range, key)}
            />
          )
        })}
      </FileSection>
    )
  },
  // `onOpen` changes on every render but always does the same.
  (previous, next) =>
    previous.file === next.file &&
    previous.isUnsaved === next.isUnsaved &&
    previous.current === next.current,
)

function summaryOf(
  state: Pick<SearchState, 'phase' | 'outcome' | 'files'>,
  isPatternEmpty: boolean,
): string {
  const { phase, outcome, files } = state
  if (isPatternEmpty) return tr('Type to search the files of this folder.')
  const total = files.reduce((sum, file) => sum + file.matches.length, 0)
  const found = tr('{0} in {1}', plural(total, 'result'), plural(files.length, 'file'))
  if (phase === 'waiting') return tr('Waiting to search...')
  if (phase === 'searching') return tr('Searching... {0}', found)
  if (phase === 'idle') return tr('Press Enter to search.')
  if (outcome === 'cancelled') return tr('Search cancelled. Incomplete: {0}', found)
  if (outcome === 'failed')
    return total === 0 ? tr('Search failed.') : tr('Search failed. Incomplete: {0}', found)
  return total === 0 ? tr('No results.') : found
}

export function LiveSearch({
  onResultOpened,
}: {
  readonly onResultOpened?: (path: WorkspacePath) => void
}) {
  const state = useSearchStore()
  const { input, replacement, phase, outcome, files, summary, isReplacing } = state
  const { setInput, setReplacement, run, cancel, replaceAll } = state
  const dirty = useWorkspaceStore(
    useShallow((workspace) =>
      workspace.openDocuments.filter((entry) => entry.isDirty).map((entry) => entry.path),
    ),
  )
  const { current, openError, open } = useOpenResult(onResultOpened)
  /** What the user is being asked about. */
  const [asked, setAsked] = useState<{ searchId: number; replacement: string } | null>(null)

  const plan = useMemo(() => planReplace(files, dirty), [files, dirty])
  const isBusy = phase === 'waiting' || phase === 'searching'
  const isComplete = phase === 'done' && outcome === 'completed'
  const canReplace = isComplete && !isReplacing && plan.files.length > 0
  const isLimited = outcome === 'limit' || files.some((file) => file.isTruncated)
  const question = asked && asked.searchId === state.searchId && canReplace ? asked : null

  const skippedNotes = [
    plan.unsaved.length > 0
      ? tr('{0} with unsaved changes will be skipped.', plural(plan.unsaved.length, 'file'))
      : '',
    plan.truncated.length > 0
      ? tr('{0} with too many matches will be skipped.', plural(plan.truncated.length, 'file'))
      : '',
  ].filter(Boolean)

  const onFieldKey = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      void run()
    }
    // Escape cancels; only the search field is also cleared by it.
    const clears = event.currentTarget.type === 'search' && input.pattern !== ''
    if (event.key !== 'Escape' || (!isBusy && !clears)) return
    event.preventDefault()
    event.stopPropagation()
    if (isBusy) cancel()
    else setInput({ pattern: '' })
  }

  const globField = (key: 'include' | 'exclude', label: string, placeholder: string) => (
    <label className="text-caption text-fg-muted flex flex-col gap-0.5">
      {label}
      <span className={FIELD}>
        <input
          type="text"
          value={input[key]}
          placeholder={placeholder}
          spellCheck={false}
          disabled={isReplacing}
          onChange={(event) => setInput({ [key]: event.target.value })}
          onKeyDown={onFieldKey}
          className={INPUT}
        />
      </span>
    </label>
  )

  return (
    <div
      role="search"
      aria-label={tr('Search in project')}
      onKeyDown={moveBetweenResults}
      className="flex h-full min-h-0 w-full flex-col"
    >
      <div className="flex shrink-0 flex-col gap-2 px-3 pt-3 pb-2">
        <div className={cx(FIELD, 'flex-wrap')}>
          {/* The toggles move under the field when the sidebar is too narrow for both. */}
          <span className="flex min-w-36 flex-1 items-center gap-1">
            <Search aria-hidden="true" className="size-icon-sm text-fg-muted shrink-0" />
            <input
              type="search"
              value={input.pattern}
              aria-label={tr('Search text')}
              placeholder={tr('Search')}
              spellCheck={false}
              maxLength={SEARCH_LIMITS.patternChars}
              disabled={isReplacing}
              onChange={(event) => setInput({ pattern: event.target.value })}
              onKeyDown={onFieldKey}
              className={INPUT}
            />
          </span>
          <span className="ml-auto flex">
            <IconButton
              label={tr('Match case')}
              icon={CaseSensitive}
              aria-pressed={input.isCaseSensitive}
              disabled={isReplacing}
              onClick={() => setInput({ isCaseSensitive: !input.isCaseSensitive })}
              className={TOGGLE}
            />
            <IconButton
              label={tr('Match whole word')}
              icon={WholeWord}
              aria-pressed={input.isWholeWord}
              disabled={isReplacing}
              onClick={() => setInput({ isWholeWord: !input.isWholeWord })}
              className={TOGGLE}
            />
            <IconButton
              label={tr('Use regular expression')}
              icon={Regex}
              aria-pressed={input.isRegex}
              disabled={isReplacing}
              onClick={() => setInput({ isRegex: !input.isRegex })}
              className={TOGGLE}
            />
          </span>
        </div>

        <div className={FIELD}>
          <input
            type="text"
            value={replacement}
            aria-label={tr('Replacement text')}
            placeholder={tr('Replace (literal text)')}
            spellCheck={false}
            disabled={isReplacing}
            onChange={(event) => setReplacement(event.target.value)}
            className={INPUT}
          />
          <IconButton
            label={tr('Replace all')}
            icon={Replace}
            tooltip={
              outcome === 'limit'
                ? tr('Replace all is not offered when results are limited')
                : tr('Replace all')
            }
            disabled={!canReplace}
            onClick={() => setAsked({ searchId: state.searchId, replacement })}
          />
        </div>

        {globField('include', tr('Files to include'), tr('e.g. src, *.ts'))}
        {globField('exclude', tr('Files to exclude'), tr('e.g. *.min.js'))}
        <p className="text-caption text-fg-muted">
          {tr('Always skips')} {SEARCH_IGNORED_DIRECTORIES.join(', ')}.
        </p>

        <div className="flex items-center gap-2 px-1">
          <p role="status" className="text-label text-fg-secondary min-w-0 flex-1">
            {isReplacing ? tr('Replacing...') : summaryOf(state, input.pattern === '')}
          </p>
          {isBusy && <IconButton label={tr('Cancel search')} icon={X} onClick={cancel} />}
        </div>
        {isLimited && <p className="text-label text-warning px-1">{tr('Results are limited')}</p>}
        {state.skippedFiles > 0 && (
          <p className="text-caption text-fg-muted px-1">
            {plural(state.skippedFiles, 'file')}{' '}
            {tr('skipped (too large, unreadable or not UTF-8 text).')}
          </p>
        )}
        {dirty.length > 0 && input.pattern !== '' && (
          <p className="text-caption text-fg-muted px-1">
            {tr('Unsaved edits are not searched (')}
            {plural(dirty.length, 'file')}).
          </p>
        )}
        {(state.error ?? openError) && (
          <p role="alert" className="text-label text-error px-1 break-words">
            {state.error ?? openError}
          </p>
        )}
        {summary && (
          <div role="status" className="text-label border-line rounded-sm border p-2">
            <p>
              {summary.replacedFiles === 0
                ? tr('Nothing was replaced.')
                : tr(
                    'Replaced {0} in {1}.',
                    plural(summary.replacedMatches, 'match', 'matches'),
                    plural(summary.replacedFiles, 'file'),
                  )}
            </p>
            {summary.skipped.length > 0 && (
              <>
                <p className="text-warning">
                  {plural(summary.skipped.length, 'file')} {tr('skipped:')}
                </p>
                <ul className="max-h-24 overflow-auto">
                  {summary.skipped.map(({ path, reason }) => (
                    <li key={path} className="text-caption text-fg-secondary break-words">
                      {path}: {reason}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-2 pb-2">
        {files.map((file) => (
          <LiveFile
            key={file.path}
            file={file}
            isUnsaved={isListed(dirty, file.path)}
            current={current?.startsWith(`${file.path}:`) ? current : null}
            onOpen={open}
          />
        ))}
      </div>

      {question && (
        <ReplaceDialog
          title={tr(
            'Replace {0} in {1}?',
            plural(plan.matchCount, 'match', 'matches'),
            plural(plan.files.length, 'file'),
          )}
          description={[
            question.replacement === ''
              ? tr('The matches will be deleted.')
              : tr('Each match will be replaced with "{0}".', question.replacement),
            ...skippedNotes,
            tr('The files are written to disk. This cannot be undone.'),
          ].join('\n')}
          onCancel={() => setAsked(null)}
          onConfirm={() => {
            setAsked(null)
            void replaceAll(question.searchId, question.replacement)
          }}
        />
      )}
    </div>
  )
}

/** Shown instead of results, never demo data, when the build has no search service. */
export function SearchUnavailable() {
  return (
    <p role="status" className="text-label text-fg-secondary px-4 py-3">
      {tr('Search is not available: the desktop app provides no search service.')}
    </p>
  )
}

export const isSearchAvailable = (): boolean => planeto.search !== undefined
