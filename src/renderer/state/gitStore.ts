/**
 * Source control of the live project. Memory only. The demo project never reaches this store's
 * service: its data is in `mocks/git.ts`. After every `await` the project is compared, so that late
 * answers for a folder that is no longer open are dropped.
 */
import type { GitBranch, GitCommit, GitRepositoryState, PlanetoGitApi } from '@shared/git'
import type { GitFileChange, OperationResult, WorkspacePath } from '@shared/types'
import { create } from 'zustand'
import { languageForName } from '../services/languages'
import { planeto } from '../services/planeto'
import { useDiffStore } from './diffStore'
import { useWorkspaceStore } from './workspaceStore'
import { tr } from '../i18n/tr'

const LOG_ENTRIES = 20

export interface GitStore {
  /** The live project the data below belongs to; `null` for the demo. */
  readonly workspaceId: string | null
  /** `null` until the first answer. */
  readonly repository: GitRepositoryState | null
  readonly branches: readonly GitBranch[]
  readonly log: readonly GitCommit[]
  /** Why the state, or the branches and history, could not be read. */
  readonly loadError: string | null
  /** Why the last action failed. */
  readonly actionError: string | null
  /** What is being done, as UI text. */
  readonly busy: string | null
  /** The commit message being written. */
  readonly message: string

  setMessage(message: string): void
  refresh(): Promise<void>
  trust(): Promise<void>
  stage(paths: readonly WorkspacePath[]): Promise<void>
  unstage(paths: readonly WorkspacePath[]): Promise<void>
  discard(paths: readonly WorkspacePath[]): Promise<void>
  commit(): Promise<void>
  createBranch(name: string): Promise<boolean>
  switchBranch(name: string): Promise<boolean>
  /** Shows the comparison over the editor; `false` when there is nothing to show. */
  openDiff(change: GitFileChange): Promise<boolean>
}

const EMPTY = {
  repository: null,
  branches: [],
  log: [],
  loadError: null,
  actionError: null,
  busy: null,
  message: '',
} as const

const failed = (message: string): OperationResult<never> => ({
  ok: false,
  error: { code: 'INTERNAL', message },
})

async function call<T>(operation: () => Promise<OperationResult<T>>): Promise<OperationResult<T>> {
  try {
    return await operation()
  } catch {
    return failed(tr('The desktop app did not respond.'))
  }
}

/** `staged` changes of a rename name both paths. */
export function pathsOf(changes: readonly GitFileChange[]): WorkspacePath[] {
  return [
    ...new Set(
      changes.flatMap(({ path, originalPath }) =>
        originalPath === undefined ? [path] : [originalPath, path],
      ),
    ),
  ]
}

const dirtyPaths = (paths?: readonly WorkspacePath[]): WorkspacePath[] =>
  useWorkspaceStore
    .getState()
    .openDocuments.filter(
      (document) => document.isDirty && (paths === undefined || paths.includes(document.path)),
    )
    .map((document) => document.path)

let loading: Promise<void> | null = null
let again = false

export const useGitStore = create<GitStore>()((set, get) => {
  const isCurrent = (workspaceId: string) => get().workspaceId === workspaceId

  const load = async (api: PlanetoGitApi, workspaceId: string): Promise<void> => {
    const state = await call(() => api.getState(workspaceId))
    if (!isCurrent(workspaceId)) return
    if (!state.ok) {
      set({ repository: null, branches: [], log: [], loadError: state.error.message })
      return
    }
    if (state.value.state !== 'ready') {
      set({ repository: state.value, branches: [], log: [], loadError: null })
      return
    }
    set({ repository: state.value })
    const [branches, log] = await Promise.all([
      call(() => api.listBranches(workspaceId)),
      call(() => api.getLog(workspaceId, LOG_ENTRIES)),
    ])
    if (!isCurrent(workspaceId)) return
    set({
      branches: branches.ok ? branches.value : [],
      log: log.ok ? log.value : [],
      loadError: !branches.ok ? branches.error.message : !log.ok ? log.error.message : null,
    })
  }

  /** One action at a time. `CANCELLED` is the user's answer, not an error. */
  const act = async (
    label: string,
    action: (api: PlanetoGitApi, workspaceId: string) => Promise<OperationResult<unknown>>,
  ): Promise<boolean> => {
    const api = planeto.git
    const { workspaceId, busy } = get()
    if (!api || workspaceId === null || busy !== null) return false
    set({ busy: label, actionError: null })
    const result = await call(() => action(api, workspaceId))
    if (!isCurrent(workspaceId)) return false
    if (!result.ok && result.error.code !== 'CANCELLED') {
      set({ actionError: result.error.message })
    }
    await get().refresh()
    if (isCurrent(workspaceId)) set({ busy: null })
    return result.ok
  }

  /**
   * Asks about unsaved edits in files that Git is about to change. Returns the documents whose edits
   * the user gave up, to be reloaded after the action; `CANCELLED` if the user backed out.
   */
  const settleUnsaved = async (
    paths: readonly WorkspacePath[],
  ): Promise<OperationResult<readonly WorkspacePath[]>> => {
    if (paths.length === 0) return { ok: true, value: [] }
    const answer = await planeto.workspace.confirmUnsaved(paths.length)
    if (!answer.ok) return answer
    if (answer.value === 'discard') return { ok: true, value: paths }
    if (answer.value === 'save') {
      for (const path of paths) {
        const saved = await useWorkspaceStore.getState().saveDocument(path)
        if (!saved.ok) return saved
      }
      if (dirtyPaths(paths).length === 0) return { ok: true, value: [] }
      return failed(tr('Not every file could be saved, so nothing was changed.'))
    }
    return { ok: false, error: { code: 'CANCELLED', message: tr('Nothing was changed.') } }
  }

  /** The user chose not to keep these edits: show what is on disk now. */
  const reload = async (paths: readonly WorkspacePath[]): Promise<void> => {
    const workspace = useWorkspaceStore.getState()
    for (const path of paths) {
      const result = await workspace.reloadDocument(path)
      if (!result.ok && result.error.code === 'NOT_FOUND') workspace.closeDocument(path)
    }
  }

  const changingFiles = (
    label: string,
    affected: () => WorkspacePath[],
    action: (api: PlanetoGitApi, workspaceId: string) => Promise<OperationResult<unknown>>,
  ): Promise<boolean> =>
    act(label, async (api, workspaceId) => {
      const settled = await settleUnsaved(affected())
      if (!settled.ok) return settled
      if (!isCurrent(workspaceId)) return failed(tr('The folder is no longer open.'))
      const result = await action(api, workspaceId)
      if (result.ok && isCurrent(workspaceId)) await reload(settled.value)
      return result
    })

  return {
    workspaceId: null,
    ...EMPTY,

    setMessage: (message) => set({ message }),

    refresh: () => {
      const api = planeto.git
      if (!api || get().workspaceId === null) return Promise.resolve()
      if (loading) {
        again = true
        return loading
      }
      loading = (async () => {
        do {
          again = false
          const { workspaceId } = get()
          if (workspaceId !== null) await load(api, workspaceId)
        } while (again)
        loading = null
      })()
      return loading
    },

    trust: async () => {
      await act(tr('Waiting for your answer'), (api, workspaceId) => api.trust(workspaceId))
    },

    stage: async (paths) => {
      await act(tr('Staging'), (api, workspaceId) => api.stage(workspaceId, paths))
    },

    unstage: async (paths) => {
      await act(tr('Unstaging'), (api, workspaceId) => api.unstage(workspaceId, paths))
    },

    discard: async (paths) => {
      await changingFiles(
        tr('Discarding'),
        () => dirtyPaths(paths),
        (api, workspaceId) => api.discard(workspaceId, paths),
      )
    },

    commit: async () => {
      const message = get().message
      if (message.trim() === '') {
        set({ actionError: tr('Enter a commit message.') })
        return
      }
      const committed = await act(tr('Committing'), (api, workspaceId) =>
        api.commit(workspaceId, message),
      )
      // Kept when typing went on meanwhile.
      if (committed && get().message === message) set({ message: '' })
    },

    createBranch: (name) =>
      // A new branch starts at HEAD: no file changes, so unsaved edits are not affected.
      act(tr('Creating branch'), (api, workspaceId) => api.createBranch(workspaceId, name)),

    switchBranch: (name) =>
      changingFiles(tr('Switching branch'), dirtyPaths, (api, workspaceId) =>
        api.switchBranch(workspaceId, name),
      ),

    openDiff: async (change) => {
      const api = planeto.git
      const { workspaceId } = get()
      if (!api || workspaceId === null) return false
      set({ actionError: null })
      const { path, staged } = change
      const result = await call(() => api.getDiff(workspaceId, path, staged))
      if (!isCurrent(workspaceId)) return false
      if (!result.ok) {
        set({ actionError: result.error.message })
        return false
      }
      const { original, modified, originalPath } = result.value
      const side = (name: string, content: string | null) =>
        content === null ? tr('{0} (no file)', name) : name
      const originalName = staged ? 'HEAD' : tr('Index')
      useDiffStore.getState().openDiff({
        id: `git:${staged ? 'staged' : 'unstaged'}:${path}`,
        title: path,
        originalLabel: side(
          originalPath === path ? originalName : `${originalName}: ${originalPath}`,
          original,
        ),
        modifiedLabel: side(staged ? tr('Index') : tr('Working tree'), modified),
        languageId: languageForName(path.slice(path.lastIndexOf('/') + 1)) ?? 'plaintext',
        original: original ?? '',
        modified: modified ?? '',
      })
      return true
    },
  }
})

/** Number of changes to show in the status bar. */
export const selectChangeCount = (state: GitStore): number =>
  state.repository?.state === 'ready' ? state.repository.status.changes.length : 0

function follow(): void {
  const project = useWorkspaceStore.getState().project
  const workspaceId = project?.source === 'live' ? project.id : null
  if (useGitStore.getState().workspaceId === workspaceId) return
  useGitStore.setState({ workspaceId, ...EMPTY })
  void useGitStore.getState().refresh()
}

useWorkspaceStore.subscribe(follow)
planeto.git?.onChanged(({ workspaceId }) => {
  if (useGitStore.getState().workspaceId === workspaceId) void useGitStore.getState().refresh()
})
follow()
