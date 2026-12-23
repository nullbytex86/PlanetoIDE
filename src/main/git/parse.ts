/** Parsers of the NUL separated outputs of Git. Pure module. Every text in them is untrusted. */
import type { GitBranch, GitCommit } from '@shared/git'
import type { GitChangeKind, GitFileChange } from '@shared/types'

const TEXT_CHARS = 500

/** One file of `status --porcelain=v2`. */
export interface StatusEntry {
  readonly path: string
  /** Previous path of a rename or copy. */
  readonly originalPath: string | null
  /** Change in the index against HEAD, or `null`. */
  readonly index: GitChangeKind | null
  /** Change of the file against the index (also `untracked` and `conflicted`), or `null`. */
  readonly worktree: GitChangeKind | null
  /** Blob in HEAD; `ours` for a conflict. `null`: none. */
  readonly headOid: string | null
  /** Blob in the index; `null`: none. */
  readonly indexOid: string | null
  /** Added with `git add -N`, or renamed in the work tree: restoring it would lose the file. */
  readonly isIntentToAdd: boolean
  /** A submodule (gitlink) in HEAD or the index. */
  readonly isSubmodule: boolean
}

export interface ParsedStatus {
  /** `null` before the first commit. */
  readonly headCommit: string | null
  readonly branch: string | null
  readonly ahead: number
  readonly behind: number
  readonly entries: readonly StatusEntry[]
}

const KINDS: Readonly<Record<string, GitChangeKind>> = {
  A: 'added',
  C: 'added',
  M: 'modified',
  T: 'modified',
  D: 'deleted',
  R: 'renamed',
}

const oid = (value: string | undefined): string | null =>
  value === undefined || /^0+$/.test(value) ? null : value

/** Splits off `count` space separated fields; the rest, spaces included, is the path. */
function fields(record: string, count: number): { head: string[]; path: string } {
  const parts = record.split(' ')
  return { head: parts.slice(0, count), path: parts.slice(count).join(' ') }
}

export function parseStatus(output: string): ParsedStatus {
  let headCommit: string | null = null
  let branch: string | null = null
  let ahead = 0
  let behind = 0
  const entries: StatusEntry[] = []
  const records = output.split('\0')

  for (let at = 0; at < records.length; at += 1) {
    const record = records[at] ?? ''
    if (record.startsWith('# branch.oid ')) {
      const value = record.slice('# branch.oid '.length)
      headCommit = value === '(initial)' ? null : value
    } else if (record.startsWith('# branch.head ')) {
      const value = record.slice('# branch.head '.length)
      branch = value === '(detached)' ? null : value
    } else if (record.startsWith('# branch.ab ')) {
      const match = /\+(\d+) -(\d+)/.exec(record)
      ahead = Number(match?.[1] ?? 0)
      behind = Number(match?.[2] ?? 0)
    } else if (record.startsWith('1 ') || record.startsWith('2 ')) {
      const isRename = record.startsWith('2 ')
      // XY sub mH mI mW hH hI [Xscore]
      const { head, path } = fields(record, isRename ? 9 : 8)
      const [x = '.', y = '.'] = head[1] ?? '..'
      // The previous path is a record of its own.
      const originalPath = isRename ? (records[(at += 1)] ?? null) : null
      entries.push({
        path,
        originalPath,
        index: KINDS[x] ?? null,
        worktree: KINDS[y] ?? null,
        headOid: oid(head[6]),
        indexOid: oid(head[7]),
        isIntentToAdd: y === 'A' || y === 'R',
        isSubmodule: head[2]?.startsWith('S') ?? false,
      })
    } else if (record.startsWith('u ')) {
      // XY sub m1 m2 m3 mW h1 h2 h3
      const { head, path } = fields(record, 10)
      entries.push({
        path,
        originalPath: null,
        index: null,
        worktree: 'conflicted',
        headOid: oid(head[8]),
        indexOid: null,
        isIntentToAdd: false,
        isSubmodule: head[2]?.startsWith('S') ?? false,
      })
    } else if (record.startsWith('? ')) {
      entries.push({
        path: record.slice(2),
        originalPath: null,
        index: null,
        worktree: 'untracked',
        headOid: null,
        indexOid: null,
        isIntentToAdd: false,
        isSubmodule: false,
      })
    }
  }
  return { headCommit, branch, ahead, behind, entries }
}

/** Staged and unstaged changes, as the contract lists them. */
export function changesOf(
  entries: readonly StatusEntry[],
  isAddressable: (path: string) => boolean,
): { changes: GitFileChange[]; omitted: number } {
  const changes: GitFileChange[] = []
  let omitted = 0
  const add = (entry: StatusEntry, kind: GitChangeKind, staged: boolean): void => {
    const { path, originalPath } = entry
    const renamed = kind === 'renamed' && originalPath !== null
    if (!isAddressable(path) || (renamed && !isAddressable(originalPath))) {
      omitted += 1
      return
    }
    changes.push(renamed ? { path, kind, staged, originalPath } : { path, kind, staged })
  }
  for (const entry of entries) {
    if (entry.index) add(entry, entry.index, true)
    if (entry.worktree) add(entry, entry.worktree, false)
  }
  return { changes, omitted }
}

/** `for-each-ref --format=%(refname:lstrip=2)%00%(HEAD)%00%(upstream:short)%00`. */
export function parseBranches(output: string): GitBranch[] {
  const parts = output.split('\0')
  const branches: GitBranch[] = []
  for (let at = 0; at + 2 < parts.length; at += 3) {
    const name = (parts[at] ?? '').replace(/^\n/, '')
    const upstream = parts[at + 2] ?? ''
    if (name === '') continue
    branches.push({ name, isCurrent: parts[at + 1] === '*', upstream: upstream || null })
  }
  return branches
}

/** `log -z --format=%H%x00%h%x00%an%x00%at%x00%s`. */
export function parseLog(output: string): GitCommit[] {
  const parts = output.split('\0')
  const commits: GitCommit[] = []
  for (let at = 0; at + 4 < parts.length; at += 5) {
    const [id = '', shortId = '', authorName = '', authored = '', subject = ''] = parts.slice(
      at,
      at + 5,
    )
    commits.push({
      id,
      shortId,
      authorName: authorName.slice(0, TEXT_CHARS),
      authoredAt: Number(authored) * 1000,
      subject: subject.slice(0, TEXT_CHARS),
    })
  }
  return commits
}
