import type { GitRepositoryState } from '@shared/git'
import type { GitFileChange, WorkspacePath } from '@shared/types'
import { Check, GitBranch, Minus, Plus, RefreshCw, ShieldAlert, Undo2 } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { EmptyState } from '../../components/ui/EmptyState'
import { IconButton } from '../../components/ui/IconButton'
import { planeto } from '../../services/planeto'
import { useDiffStore } from '../../state/diffStore'
import { pathsOf, useGitStore } from '../../state/gitStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { ChangeList } from './ChangeList'
import { tr } from '../../i18n/tr'

const BUTTON =
  'h-control border-line bg-control text-label hover:bg-hover active:bg-pressed disabled:opacity-disabled flex shrink-0 items-center justify-center gap-1.5 rounded-sm border px-3 disabled:hover:bg-control'
const FIELD =
  'border-line-control bg-input text-body placeholder:text-fg-muted w-full min-w-0 rounded-sm border px-2'

interface LiveSourceControlProps {
  readonly onChangeOpened?: (path: WorkspacePath) => void
}

export function LiveSourceControl({ onChangeOpened }: LiveSourceControlProps) {
  const repository = useGitStore((state) => state.repository)
  const loadError = useGitStore((state) => state.loadError)
  const actionError = useGitStore((state) => state.actionError)
  const busy = useGitStore((state) => state.busy)
  const refresh = useGitStore((state) => state.refresh)
  const rootRef = useRef<HTMLDivElement>(null)
  const wasBusy = useRef(false)

  // A row or button that was used may be gone: keep the focus in the panel.
  useEffect(() => {
    if (wasBusy.current && busy === null && document.activeElement === document.body) {
      rootRef.current?.focus()
    }
    wasBusy.current = busy !== null
  }, [busy])

  if (!planeto.git) {
    return (
      <EmptyState
        icon={GitBranch}
        title={tr('Source control is not available')}
        description={tr('The desktop app does not provide Git here.')}
      />
    )
  }

  return (
    <div
      ref={rootRef}
      role="group"
      aria-label={tr('Source Control')}
      tabIndex={-1}
      className="focus-visible:shadow-focus-inset flex h-full min-h-0 w-full flex-col overflow-auto outline-none"
    >
      {/* The sidebar has the view's heading: this row is the branch and nothing else. */}
      <div className="flex shrink-0 items-center gap-1 pt-2 pr-2 pl-4">
        {repository?.state === 'ready' ? (
          <BranchPicker branch={repository.status.branch} />
        ) : (
          <span className="flex-1" />
        )}
        <IconButton
          label={tr('Refresh source control')}
          icon={RefreshCw}
          onClick={() => void refresh()}
        />
      </div>
      <p role="status" className="text-label text-fg-secondary px-4 empty:hidden">
        {busy !== null ? `${busy}…` : repository === null && !loadError ? tr('Loading…') : ''}
      </p>
      {(actionError ?? loadError) && (
        <p role="alert" className="text-label text-error px-4 py-1 break-words">
          {actionError ?? loadError}
        </p>
      )}
      {repository?.state === 'unavailable' && (
        <p className="text-label text-fg-secondary px-4 py-2">{repository.message}</p>
      )}
      {repository?.state === 'untrusted' && <Untrusted settings={repository.settings} />}
      {repository?.state === 'ready' && (
        <Repository repository={repository} onChangeOpened={onChangeOpened} />
      )}
    </div>
  )
}

function Untrusted({ settings }: { readonly settings: readonly string[] }) {
  const trust = useGitStore((state) => state.trust)
  const busy = useGitStore((state) => state.busy)
  const titleId = useId()

  return (
    <section
      aria-labelledby={titleId}
      className="border-line bg-card mx-4 mt-2 flex shrink-0 flex-col gap-2 rounded-md border p-3"
    >
      <h3 id={titleId} className="text-body text-fg flex items-center gap-2 font-semibold">
        <ShieldAlert aria-hidden="true" className="text-warning size-icon-md shrink-0" />
        {tr('Git has not been run')}
      </h3>
      <p className="text-label text-fg-secondary">
        {tr(
          'The configuration of this repository has settings that could start programs on your computer:',
        )}
      </p>
      <ul className="text-label text-fg font-mono break-all">
        {settings.map((setting) => (
          <li key={setting}>{setting}</li>
        ))}
      </ul>
      <p className="text-label text-fg-secondary">
        {tr(
          'Trust it only if you know where it comes from. Trust lasts until the folder is closed or the configuration changes.',
        )}
      </p>
      <button
        type="button"
        disabled={busy !== null}
        onClick={() => void trust()}
        className={BUTTON}
      >
        {tr('Trust repository…')}
      </button>
    </section>
  )
}

interface RepositoryProps extends LiveSourceControlProps {
  readonly repository: Extract<GitRepositoryState, { state: 'ready' }>
}

function Repository({ repository, onChangeOpened }: RepositoryProps) {
  const { status, pendingOperation, isTruncated, omittedChanges } = repository
  const { ahead, behind, changes } = status
  const busy = useGitStore((state) => state.busy)
  const stage = useGitStore((state) => state.stage)
  const unstage = useGitStore((state) => state.unstage)
  const discard = useGitStore((state) => state.discard)
  const openDiff = useGitStore((state) => state.openDiff)
  const comparedId = useDiffStore((state) => state.diff?.id)

  const staged = changes.filter((change) => change.staged)
  const unstaged = changes.filter((change) => !change.staged)
  const conflicted = unstaged.some((change) => change.kind === 'conflicted')
  const discardable = unstaged.filter((change) => change.kind !== 'conflicted')
  const isBusy = busy !== null

  const open = async (change: GitFileChange) => {
    if (await openDiff(change)) onChangeOpened?.(change.path)
  }
  const comparedPath = (side: 'staged' | 'unstaged') =>
    comparedId?.startsWith(`git:${side}:`) ? comparedId.slice(`git:${side}:`.length) : null

  return (
    <>
      <div className="flex shrink-0 flex-col gap-2 px-4 pt-1 pb-2">
        {(ahead > 0 || behind > 0) && (
          <p className="text-label text-fg-secondary pl-5">
            {ahead} {tr('ahead,')} {behind} {tr('behind')}
          </p>
        )}
        <CreateBranchForm />
        {(pendingOperation !== null || conflicted) && (
          <p className="text-label text-warning">
            {pendingOperation !== null
              ? tr('A {0} is in progress.', pendingOperation)
              : tr('There are conflicts.')}{' '}
            {tr('Finish it in the terminal. Commit is disabled until then.')}
          </p>
        )}
        <CommitForm
          hasStaged={staged.length > 0}
          isBlocked={pendingOperation !== null || conflicted}
        />
      </div>

      <div className="shrink-0 px-2 pb-2">
        {changes.length === 0 && (
          <p className="text-label text-fg-secondary px-2">{tr('No changes.')}</p>
        )}
        {isTruncated && (
          <p className="text-label text-warning px-2">{tr('Only the first changes are listed.')}</p>
        )}
        {omittedChanges > 0 && (
          <p className="text-label text-warning px-2">
            {omittedChanges}{' '}
            {omittedChanges === 1 ? tr('change has a name') : tr('changes have names')}{' '}
            {tr('PlanetoIDE cannot address. Commit them with another tool.')}
          </p>
        )}
        <ChangeList
          title={tr('Staged Changes')}
          changes={staged}
          activePath={comparedPath('staged')}
          openLabel={tr('Show changes')}
          onOpen={(change) => void open(change)}
          headerAction={
            <IconButton
              label={tr('Unstage all')}
              icon={Minus}
              disabled={isBusy}
              onClick={() => void unstage(pathsOf(staged))}
            />
          }
          renderActions={(change, name) => (
            <IconButton
              label={tr('Unstage {0}', name)}
              icon={Minus}
              disabled={isBusy}
              onClick={() => void unstage(pathsOf([change]))}
            />
          )}
        />
        <ChangeList
          title={tr('Changes')}
          changes={unstaged}
          activePath={comparedPath('unstaged')}
          openLabel={tr('Show changes')}
          onOpen={(change) => void open(change)}
          headerAction={
            <>
              <IconButton
                label={tr('Discard all changes')}
                icon={Undo2}
                disabled={isBusy || discardable.length === 0}
                onClick={() => void discard(discardable.map((change) => change.path))}
              />
              <IconButton
                label={tr('Stage all')}
                icon={Plus}
                disabled={isBusy}
                onClick={() => void stage(unstaged.map((change) => change.path))}
              />
            </>
          }
          renderActions={(change, name) => (
            <>
              {change.kind === 'conflicted' ? (
                // Keeps the status letters and the stage buttons in their columns.
                <span aria-hidden="true" className="size-control shrink-0" />
              ) : (
                <IconButton
                  label={tr('Discard changes in {0}', name)}
                  icon={Undo2}
                  disabled={isBusy}
                  onClick={() => void discard([change.path])}
                />
              )}
              <IconButton
                label={
                  change.kind === 'conflicted'
                    ? tr('Mark {0} resolved', name)
                    : tr('Stage {0}', name)
                }
                icon={Plus}
                disabled={isBusy}
                onClick={() => void stage([change.path])}
              />
            </>
          )}
        />
        <History />
      </div>
    </>
  )
}

/** The one place the panel names the branch: a picker once there are branches to choose from. */
function BranchPicker({ branch }: { readonly branch: string | null }) {
  const branches = useGitStore((state) => state.branches)
  const busy = useGitStore((state) => state.busy)
  const switchBranch = useGitStore((state) => state.switchBranch)
  const current = branches.find((candidate) => candidate.isCurrent)?.name ?? ''
  const [chosen, setChosen] = useState<string | null>(null)
  const selected = chosen ?? current
  const isBusy = busy !== null
  const label = branch ?? tr('Detached HEAD')

  // Choosing and switching are separate: arrow keys change a closed select.
  const submitSwitch = async (event: FormEvent) => {
    event.preventDefault()
    if (selected === '' || selected === current) return
    await switchBranch(selected)
    setChosen(null)
  }

  return (
    <>
      <GitBranch aria-hidden="true" className="size-icon-sm shrink-0" strokeWidth={1.75} />
      {branches.length === 0 ? (
        <span className="text-label text-fg-secondary min-w-0 flex-1 truncate" title={label}>
          {label}
        </span>
      ) : (
        <form className="flex min-w-0 flex-1 gap-1" onSubmit={(event) => void submitSwitch(event)}>
          <select
            aria-label={tr('Branch')}
            title={selected || label}
            value={selected}
            onChange={(event) => setChosen(event.target.value)}
            className={`${FIELD} h-control flex-1`}
          >
            {current === '' && <option value="">{label}</option>}
            {branches.map((candidate) => (
              <option key={candidate.name} value={candidate.name}>
                {candidate.name}
              </option>
            ))}
          </select>
          {selected !== current && (
            <button type="submit" disabled={isBusy} className={BUTTON}>
              {tr('Switch')}
            </button>
          )}
        </form>
      )}
    </>
  )
}

function CreateBranchForm() {
  const busy = useGitStore((state) => state.busy)
  const createBranch = useGitStore((state) => state.createBranch)
  const [name, setName] = useState('')

  const submitCreate = async (event: FormEvent) => {
    event.preventDefault()
    if (name === '') return
    if (await createBranch(name)) setName('')
  }

  return (
    <form className="flex gap-1" onSubmit={(event) => void submitCreate(event)}>
      <input
        type="text"
        value={name}
        onChange={(event) => setName(event.target.value)}
        aria-label={tr('New branch name')}
        placeholder={tr('New branch')}
        spellCheck={false}
        className={`${FIELD} h-control flex-1`}
      />
      <button type="submit" disabled={busy !== null || name === ''} className={BUTTON}>
        {tr('Create')}
      </button>
    </form>
  )
}

function CommitForm({
  hasStaged,
  isBlocked,
}: {
  readonly hasStaged: boolean
  readonly isBlocked: boolean
}) {
  const message = useGitStore((state) => state.message)
  const setMessage = useGitStore((state) => state.setMessage)
  const commit = useGitStore((state) => state.commit)
  const busy = useGitStore((state) => state.busy)
  const hasUnsaved = useWorkspaceStore((state) =>
    state.openDocuments.some((document) => document.isDirty),
  )
  const noteId = useId()
  const canCommit = busy === null && !isBlocked && hasStaged && message.trim() !== ''

  return (
    <>
      <textarea
        rows={2}
        value={message}
        onChange={(event) => setMessage(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return
          event.preventDefault()
          if (canCommit) void commit()
        }}
        aria-label={tr('Commit message')}
        aria-describedby={noteId}
        placeholder={tr('Commit message (Ctrl+Enter)')}
        className={`${FIELD} shrink-0 resize-y py-1`}
      />
      <button
        type="button"
        disabled={!canCommit}
        aria-describedby={noteId}
        onClick={() => void commit()}
        className={BUTTON}
      >
        <Check aria-hidden="true" className="size-icon-sm" />
        {tr('Commit')}
      </button>
      <p id={noteId} className="text-label text-fg-secondary">
        {tr('Repository hooks are not run and commits are not signed.')}
        {hasUnsaved && tr(' Unsaved edits are not part of the commit.')}
      </p>
    </>
  )
}

function History() {
  const log = useGitStore((state) => state.log)
  const headingId = useId()
  if (log.length === 0) return null

  return (
    <section aria-labelledby={headingId} className="px-2 pt-3">
      <h3 id={headingId} className="text-label text-fg-muted font-semibold">
        {tr('Recent Commits')}
      </h3>
      <ul>
        {log.map((commit) => (
          <li key={commit.id} className="py-1">
            <p className="text-label text-fg truncate" title={commit.subject}>
              {commit.subject}
            </p>
            <p className="text-caption text-fg-secondary truncate">
              <span className="font-mono">{commit.shortId}</span> · {commit.authorName} ·{' '}
              {new Date(commit.authoredAt).toLocaleDateString('en-US')}
            </p>
          </li>
        ))}
      </ul>
    </section>
  )
}
