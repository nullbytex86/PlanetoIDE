import { GitBranch } from 'lucide-react'
import type { ReactNode } from 'react'
import { Badge } from '../../components/ui/Badge'
import { selectChangeCount, useGitStore } from '../../state/gitStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { useDemoGitStatus } from './useDemoGitStatus'
import { tr } from '../../i18n/tr'

export interface GitStatusItemProps {
  /** Makes the item a button, e.g. to show the Source Control view. */
  readonly onOpen?: () => void
}

/** Status bar item with the branch. Renders nothing until there is a status to show. */
export function GitStatusItem({ onOpen }: GitStatusItemProps) {
  const isLive = useWorkspaceStore((state) => state.project?.source === 'live')
  return isLive ? <LiveItem onOpen={onOpen} /> : <DemoItem onOpen={onOpen} />
}

function LiveItem({ onOpen }: GitStatusItemProps) {
  const repository = useGitStore((state) => state.repository)
  const changes = useGitStore(selectChangeCount)
  if (repository?.state === 'untrusted') {
    return <Item onOpen={onOpen}>{tr('Git: not trusted')}</Item>
  }
  if (repository?.state !== 'ready') return null

  const { branch, ahead, behind } = repository.status
  return (
    <Item onOpen={onOpen}>
      <span className="max-w-40 truncate">{branch ?? tr('Detached HEAD')}</span>
      {(ahead > 0 || behind > 0) && (
        <>
          <span aria-hidden="true">
            ↑{ahead} ↓{behind}
          </span>
          <span className="sr-only">
            {ahead} {tr('ahead,')} {behind} {tr('behind')}
          </span>
        </>
      )}
      <span>
        {changes}
        {repository.isTruncated ? '+' : ''} {changes === 1 ? 'change' : 'changes'}
      </span>
    </Item>
  )
}

function DemoItem({ onOpen }: GitStatusItemProps) {
  const result = useDemoGitStatus()
  if (!result?.ok) return null

  const { branch, ahead, behind } = result.value
  return (
    <Item onOpen={onOpen}>
      <span className="max-w-40 truncate">{branch ?? tr('Detached HEAD')}</span>
      <span aria-hidden="true">
        ↑{ahead} ↓{behind}
      </span>
      <span className="sr-only">
        {ahead} {tr('ahead,')} {behind} {tr('behind')}
      </span>
      <Badge kind="Demo" title={tr('Sample data, not a real repository')} />
    </Item>
  )
}

function Item({ onOpen, children }: GitStatusItemProps & { readonly children: ReactNode }) {
  const content = (
    <>
      <GitBranch aria-hidden="true" className="size-icon-sm shrink-0" strokeWidth={1.75} />
      {children}
    </>
  )
  if (!onOpen) return <span className="flex h-full items-center gap-1.5 px-2">{content}</span>
  return (
    <button
      type="button"
      title={tr('Show Source Control')}
      onClick={onOpen}
      className="hover:bg-hover active:bg-pressed focus-visible:shadow-focus-inset flex h-full items-center gap-1.5 px-2 outline-none"
    >
      {content}
    </button>
  )
}
