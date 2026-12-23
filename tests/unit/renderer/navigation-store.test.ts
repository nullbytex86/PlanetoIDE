// @vitest-environment jsdom
import type { WorkspacePath } from '@shared/types'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  canGo,
  HISTORY_SIZE,
  useNavigationStore,
} from '../../../src/renderer/state/navigationStore'
import { useWorkspaceStore } from '../../../src/renderer/state/workspaceStore'

const p = (value: string) => value as WorkspacePath

describe('navigationStore', () => {
  beforeEach(() => {
    useNavigationStore.getState().clear()
    vi.restoreAllMocks()
  })

  it('tracks visits, cursor lines, back and forward navigation', async () => {
    const reveal = vi
      .spyOn(useWorkspaceStore.getState(), 'revealRange')
      .mockResolvedValue({ ok: true, value: undefined })

    const store = useNavigationStore.getState()
    store.visit(p('src/a.ts'))
    store.setLine(p('src/a.ts'), 12)
    store.visit(p('src/b.ts'))
    store.setLine(p('src/b.ts'), 4)

    expect(canGo(useNavigationStore.getState(), -1)).toBe(true)
    expect(canGo(useNavigationStore.getState(), 1)).toBe(false)

    await useNavigationStore.getState().go(-1)
    expect(reveal).toHaveBeenLastCalledWith(p('src/a.ts'), {
      start: { line: 12, column: 1 },
      end: { line: 12, column: 1 },
    })
    expect(canGo(useNavigationStore.getState(), 1)).toBe(true)

    await useNavigationStore.getState().go(1)
    expect(reveal).toHaveBeenLastCalledWith(p('src/b.ts'), {
      start: { line: 4, column: 1 },
      end: { line: 4, column: 1 },
    })
  })

  it('drops forward history when visiting a new file and caps at HISTORY_SIZE', () => {
    const store = useNavigationStore.getState()
    for (let i = 0; i < HISTORY_SIZE + 10; i++) {
      store.visit(p(`src/file-${i}.ts`))
    }
    expect(useNavigationStore.getState().entries).toHaveLength(HISTORY_SIZE)

    useNavigationStore.setState({ index: 2 })
    store.visit(p('src/branch.ts'))
    const state = useNavigationStore.getState()
    expect(state.entries).toHaveLength(4)
    expect(state.entries[3]?.path).toBe(p('src/branch.ts'))
  })

  it('skips files that can no longer be opened', async () => {
    const reveal = vi
      .spyOn(useWorkspaceStore.getState(), 'revealRange')
      .mockResolvedValueOnce({
        ok: false,
        error: { code: 'NOT_FOUND', message: 'Missing' },
      })
      .mockResolvedValueOnce({ ok: true, value: undefined })

    const store = useNavigationStore.getState()
    store.visit(p('src/first.ts'))
    store.visit(p('src/deleted.ts'))
    store.visit(p('src/current.ts'))

    await useNavigationStore.getState().go(-1)
    expect(reveal).toHaveBeenCalledTimes(2)
    expect(reveal).toHaveBeenLastCalledWith(p('src/first.ts'), {
      start: { line: 1, column: 1 },
      end: { line: 1, column: 1 },
    })
    expect(useNavigationStore.getState().entries.map((entry) => entry.path)).toEqual([
      p('src/first.ts'),
      p('src/current.ts'),
    ])
  })
})
