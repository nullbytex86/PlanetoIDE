import type { GitFileChange, WorkspacePath } from '@shared/types'
import { Check, Minus, Plus, TriangleAlert } from 'lucide-react'
import { useId, useState } from 'react'
import { EmptyState } from '../../components/ui/EmptyState'
import { IconButton } from '../../components/ui/IconButton'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { ChangeList } from './ChangeList'
import { useDemoGitStatus } from './useDemoGitStatus'
import { tr } from '../../i18n/tr'

/** Architectural Source Control view: changes list on top, commit box pinned to bottom. */
export function DemoSourceControl({
  onChangeOpened,
}: {
  readonly onChangeOpened?: (path: WorkspacePath) => void
}) {
  const result = useDemoGitStatus()
  const activePath = useWorkspaceStore((state) => state.activeDocumentPath)
  const openDocument = useWorkspaceStore((state) => state.openDocument)
  const [error, setError] = useState('')
  const reasonId = useId()

  if (!result) {
    return (
      <p role="status" className="text-label text-fg-secondary h-full min-h-0 p-3">
        {tr('Loading source control...')}
      </p>
    )
  }
  if (!result.ok) {
    return (
      <EmptyState
        icon={TriangleAlert}
        title={tr('Source control is not available')}
        description={result.error.message}
      />
    )
  }

  const { changes } = result.value

  const open = async ({ path }: GitFileChange) => {
    const opened = await openDocument(path)
    setError(opened.ok ? '' : opened.error.message)
    if (opened.ok) onChangeOpened?.(path)
  }

  const listProps = {
    activePath,
    openLabel: tr('Open file'),
    headerAction: <span aria-hidden="true" className="size-control shrink-0" />,
    onOpen: (change: GitFileChange) => void open(change),
    renderActions: ({ staged }: GitFileChange, name: string) => (
      <IconButton
        label={tr('{0} {1} (open a folder first)', staged ? 'Unstage' : 'Stage', name)}
        icon={staged ? Minus : Plus}
        aria-describedby={reasonId}
        disabled
      />
    ),
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      <div className="min-h-0 flex-1 overflow-auto px-2 pt-1 pb-2">
        {changes.length === 0 && (
          <p className="text-label text-fg-secondary px-2">{tr('No changes.')}</p>
        )}
        <ChangeList
          title={tr('Staged Changes')}
          changes={changes.filter((change) => change.staged)}
          {...listProps}
        />
        <ChangeList
          title={tr('Changes')}
          changes={changes.filter((change) => !change.staged)}
          {...listProps}
        />
        {error && (
          <p role="alert" className="text-label text-error px-2 pt-2">
            {error}
          </p>
        )}
      </div>

      <div className="border-line flex shrink-0 flex-col gap-2 border-t p-3">
        <textarea
          rows={2}
          disabled
          aria-label={tr('Commit message')}
          aria-describedby={reasonId}
          placeholder={tr('Commit message')}
          className="border-line bg-input text-label text-fg placeholder:text-fg-muted disabled:opacity-disabled w-full shrink-0 resize-none rounded-sm border px-2.5 py-1.5"
        />
        <button
          type="button"
          disabled
          aria-describedby={reasonId}
          className="h-control border-line bg-elevated text-label text-fg-secondary disabled:opacity-disabled flex shrink-0 items-center justify-center gap-1.5 rounded-sm border px-3 font-medium"
        >
          <Check aria-hidden="true" className="size-icon-sm" />
          {tr('Commit changes')}
        </button>
        <span id={reasonId} className="sr-only">
          {tr('Open a real Git folder to commit changes.')}
        </span>
      </div>
    </div>
  )
}
