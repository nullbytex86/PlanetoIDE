/**
 * State of the language services of the live project: server status and the diagnostics of the
 * open files. The demo project uses `mocks/language.ts` and never appears here.
 */
import type { LanguageDiagnosticsEvent, LanguageServerState } from '@shared/language'
import type { Diagnostic, WorkspacePath } from '@shared/types'
import { create } from 'zustand'
import { planeto } from '../services/planeto'
import { useWorkspaceStore } from './workspaceStore'

const NOTICE_MS = 6000

export interface LanguageStore extends LanguageServerState {
  /** The live folder whose language services are in use; `null` in the demo and without them. */
  readonly workspaceId: string | null
  /** Only for open files: the server does not analyse the whole project. */
  readonly diagnostics: ReadonlyMap<WorkspacePath, readonly Diagnostic[]>
  /** A short message about the last action, e.g. a definition outside the folder. */
  readonly notice: string | null
  showNotice(message: string): void
  restart(): Promise<void>
}

const INITIAL = {
  status: 'stopped',
  message: null,
  diagnostics: new Map<WorkspacePath, readonly Diagnostic[]>(),
  notice: null,
} as const

let noticeTimer: ReturnType<typeof setTimeout> | undefined
/** Counts state events, so that a late `getState` answer cannot undo a newer one. */
let stateEvents = 0

export const useLanguageStore = create<LanguageStore>()((set, get) => ({
  ...INITIAL,
  workspaceId: null,
  showNotice: (message) => {
    clearTimeout(noticeTimer)
    set({ notice: message })
    noticeTimer = setTimeout(() => set({ notice: null }), NOTICE_MS)
  },
  restart: async () => {
    const { workspaceId, showNotice } = get()
    if (workspaceId === null || !planeto.language) return
    const result = await planeto.language.restart(workspaceId)
    if (!result.ok && get().workspaceId === workspaceId) showNotice(result.error.message)
  },
}))

function applyDiagnostics(event: LanguageDiagnosticsEvent): void {
  const { workspaceId, diagnostics } = useLanguageStore.getState()
  if (event.workspaceId !== workspaceId) return
  if (event.diagnostics.length === 0 && !diagnostics.has(event.path)) return
  const next = new Map(diagnostics)
  if (event.diagnostics.length === 0) next.delete(event.path)
  else next.set(event.path, event.diagnostics)
  useLanguageStore.setState({ diagnostics: next })
}

function followProject(): void {
  const api = planeto.language
  const { project } = useWorkspaceStore.getState()
  const workspaceId = api && project?.source === 'live' ? project.id : null
  if (workspaceId === useLanguageStore.getState().workspaceId) return
  clearTimeout(noticeTimer)
  useLanguageStore.setState({ ...INITIAL, workspaceId })
  if (!api || workspaceId === null) return
  const seen = stateEvents
  void api.getState(workspaceId).then((result) => {
    if (!result.ok || seen !== stateEvents) return
    if (useLanguageStore.getState().workspaceId !== workspaceId) return
    useLanguageStore.setState({ status: result.value.status, message: result.value.message })
  })
}

planeto.language?.onStateChange((event) => {
  if (event.workspaceId !== useLanguageStore.getState().workspaceId) return
  stateEvents += 1
  useLanguageStore.setState({ status: event.status, message: event.message })
})
planeto.language?.onDiagnostics(applyDiagnostics)
useWorkspaceStore.subscribe(followProject)
followProject()
