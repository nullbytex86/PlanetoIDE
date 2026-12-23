import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAIN_DOCUMENT_PATH } from '../../../src/renderer/mocks/workspace'
import { useDiffStore, type DiffContent } from '../../../src/renderer/state/diffStore'
import { useWorkspaceStore } from '../../../src/renderer/state/workspaceStore'

// No preload bridge: the stores run on the demo project, as in a browser.
vi.hoisted(() => {
  vi.stubGlobal('window', {})
})

const diff: DiffContent = {
  id: 'main.js:working',
  title: 'main.js',
  originalLabel: 'Index',
  modifiedLabel: 'Working tree',
  languageId: 'javascript',
  original: '',
  modified: 'one',
}

const workspace = () => useWorkspaceStore.getState()
const shown = () => useDiffStore.getState().diff
const range = { start: { line: 2, column: 1 }, end: { line: 2, column: 4 } }

/** A demo file that is not open after loading. */
let other = ''

beforeAll(async () => {
  await workspace().load()
  const open = new Set(workspace().openDocuments.map((document) => document.path))
  const file = workspace().tree.find((node) => node.kind === 'file' && !open.has(node.path))
  other = file?.path ?? ''
})

beforeEach(() => {
  useDiffStore.getState().closeDiff()
})

describe('diffStore', () => {
  it('opens, replaces and closes a comparison', () => {
    useDiffStore.getState().openDiff(diff)
    expect(shown()).toEqual(diff)
    useDiffStore.getState().openDiff({ ...diff, modified: 'two' })
    expect(shown()?.modified).toBe('two')
    useDiffStore.getState().closeDiff()
    expect(shown()).toBeNull()
  })

  it('stays open while nothing else is asked for', () => {
    useDiffStore.getState().openDiff(diff)
    workspace().setCursor({ line: 3, column: 1 })
    expect(shown()).toEqual(diff)
  })

  it('closes when a range is revealed, opening a file that was not open', async () => {
    expect(other).not.toBe('')
    useDiffStore.getState().openDiff(diff)
    const result = await workspace().revealRange(other, range)

    expect(result.ok).toBe(true)
    expect(workspace().activeDocumentPath).toBe(other)
    expect(workspace().openDocuments.map((document) => document.path)).toContain(other)
    expect(workspace().revealRequest).toMatchObject({ path: other, range })
    expect(shown()).toBeNull()
  })

  it('closes when a range of the active file is revealed again', async () => {
    await workspace().revealRange(other, range)
    useDiffStore.getState().openDiff(diff)
    await workspace().revealRange(other, range)
    expect(shown()).toBeNull()
  })

  it('closes when another document becomes active', () => {
    useDiffStore.getState().openDiff(diff)
    expect(workspace().activeDocumentPath).not.toBe(MAIN_DOCUMENT_PATH)
    workspace().setActiveDocument(MAIN_DOCUMENT_PATH)
    expect(shown()).toBeNull()
  })
})
