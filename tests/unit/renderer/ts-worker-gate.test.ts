import { describe, expect, it, vi } from 'vitest'
import type { BuiltInMode } from '../../../src/renderer/features/editor/liveLanguage/builtInGate'
import { createTsWorkerGate } from '../../../src/renderer/features/editor/tsWorkerGate'

function setup(initial: BuiltInMode) {
  let mode = initial
  let changed = (): void => {}
  let isInEditor = true
  const target = new EventTarget()
  const gate = createTsWorkerGate({
    mode: () => mode,
    onModeChange: (listener) => {
      changed = listener
    },
    target,
    isEditorEvent: () => isInEditor,
  })
  return {
    gate,
    create: vi.fn(() => 'worker'),
    use: (inEditor = true) => {
      isInEditor = inEditor
      target.dispatchEvent(new Event('keydown'))
    },
    switchTo: (next: BuiltInMode) => {
      mode = next
      changed()
    },
  }
}

describe('TypeScript worker gate', () => {
  it('starts the worker on the first use of an editor, not before', async () => {
    const { gate, create, use } = setup('on')
    const worker = gate(create)
    use(false)
    expect(create).not.toHaveBeenCalled()
    use()
    await expect(worker).resolves.toBe('worker')
    expect(gate(create)).toBe('worker')
  })

  it('starts it at once for a folder that is not trusted', () => {
    const { gate, create } = setup('syntax')
    expect(gate(create)).toBe('worker')
  })

  it('does not start it while the language server answers', async () => {
    const { gate, create, use, switchTo } = setup('off')
    const worker = gate(create)
    use()
    expect(create).not.toHaveBeenCalled()
    switchTo('on')
    await expect(worker).resolves.toBe('worker')
  })
})
