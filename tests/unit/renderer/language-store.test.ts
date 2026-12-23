import type {
  LanguageDiagnosticsEvent,
  LanguageStateEvent,
  PlanetoLanguageApi,
} from '@shared/language'
import type { ProjectInfo } from '@shared/types'
import { describe, expect, it, vi } from 'vitest'

const listeners: {
  state?: (event: LanguageStateEvent) => void
  diagnostics?: (event: LanguageDiagnosticsEvent) => void
} = {}

const language: Pick<PlanetoLanguageApi, 'getState' | 'onStateChange' | 'onDiagnostics'> = {
  getState: () => Promise.resolve({ ok: true, value: { status: 'stopped', message: null } }),
  onStateChange: (listener) => {
    listeners.state = listener
    return () => {}
  },
  onDiagnostics: (listener) => {
    listeners.diagnostics = listener
    return () => {}
  },
}

const workspace = { onChange: () => () => {} }
const appWindow = { onSaveAllRequested: () => () => {}, setUnsavedCount: () => Promise.resolve() }
vi.stubGlobal('window', { planeto: { language, workspace, window: appWindow } })
const { useLanguageStore } = await import('../../../src/renderer/state/languageStore')
const { useWorkspaceStore } = await import('../../../src/renderer/state/workspaceStore')

const project = (id: string, source: ProjectInfo['source']): ProjectInfo => ({
  id,
  name: id,
  source,
})

const problem = (workspaceId: string, count: number): LanguageDiagnosticsEvent => ({
  workspaceId,
  path: 'a.ts',
  version: null,
  diagnostics: Array.from({ length: count }, () => ({
    path: 'a.ts',
    range: { start: { line: 1, column: 1 }, end: { line: 1, column: 2 } },
    severity: 'error' as const,
    message: 'x',
    origin: 'typescript',
  })),
})

describe('language store', () => {
  it('follows the live folder and ignores other folders', () => {
    useWorkspaceStore.setState({ project: project('demo', 'demo') })
    expect(useLanguageStore.getState().workspaceId).toBeNull()

    useWorkspaceStore.setState({ project: project('one', 'live') })
    listeners.state?.({ workspaceId: 'one', status: 'ready', message: null })
    listeners.state?.({ workspaceId: 'old', status: 'failed', message: 'no' })
    listeners.diagnostics?.(problem('old', 1))
    expect(useLanguageStore.getState()).toMatchObject({ status: 'ready' })
    expect(useLanguageStore.getState().diagnostics.size).toBe(0)

    listeners.diagnostics?.(problem('one', 2))
    expect(useLanguageStore.getState().diagnostics.get('a.ts')).toHaveLength(2)
    listeners.diagnostics?.(problem('one', 0))
    expect(useLanguageStore.getState().diagnostics.size).toBe(0)

    listeners.diagnostics?.(problem('one', 1))
    useWorkspaceStore.setState({ project: project('two', 'live') })
    expect(useLanguageStore.getState()).toMatchObject({ workspaceId: 'two', status: 'stopped' })
    expect(useLanguageStore.getState().diagnostics.size).toBe(0)
  })
})
