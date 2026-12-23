import type { PlanetoLanguageApi } from '@shared/language'
import type { OperationResult } from '@shared/types'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { gateBuiltInProviders } from '../../../src/renderer/features/editor/liveLanguage/builtInGate'
import { createDocumentSync } from '../../../src/renderer/features/editor/liveLanguage/documentSync'

const OK: OperationResult = { ok: true, value: undefined }

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

function setup() {
  const api = {
    openDocument: vi.fn<PlanetoLanguageApi['openDocument']>(() => Promise.resolve(OK)),
    changeDocument: vi.fn<PlanetoLanguageApi['changeDocument']>(() => Promise.resolve(OK)),
    closeDocument: vi.fn<PlanetoLanguageApi['closeDocument']>(() => Promise.resolve(OK)),
  }
  return { api, sync: createDocumentSync({ api, workspaceId: 'ws' }) }
}

const file = (content: string, path = 'a.ts') => ({ path, content })

describe('document sync', () => {
  it('opens, debounces changes and closes; other files stay out', async () => {
    const { api, sync } = setup()
    sync.update([file('1'), file('text', 'notes.md')])
    expect(api.openDocument.mock.calls).toEqual([
      ['ws', { path: 'a.ts', version: 1, content: '1' }],
    ])
    sync.update([file('12')])
    sync.update([file('123')])
    expect(api.changeDocument).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(150)
    expect(api.changeDocument.mock.calls).toEqual([
      ['ws', { path: 'a.ts', version: 2, content: '123' }],
    ])
    sync.update([])
    expect(api.closeDocument).toHaveBeenCalledWith('ws', 'a.ts')
    await expect(sync.flush('a.ts')).resolves.toBeNull()
  })

  it('sends a waiting change before a request', async () => {
    const { api, sync } = setup()
    sync.update([file('1')])
    sync.update([file('12')])
    await expect(sync.flush('a.ts')).resolves.toBe(2)
    expect(api.changeDocument).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(500)
    expect(api.changeDocument).toHaveBeenCalledOnce()
  })

  it('opens a refused document again once a place is free', async () => {
    const { api, sync } = setup()
    sync.update([file('1')])
    api.openDocument.mockResolvedValueOnce({
      ok: false,
      error: { code: 'NOT_AVAILABLE', message: 'full' },
    })
    sync.update([file('1'), file('2', 'b.ts')])
    await expect(sync.flush('b.ts')).resolves.toBeNull()
    sync.update([file('2', 'b.ts')])
    expect(api.openDocument).toHaveBeenCalledTimes(3)
    await expect(sync.flush('b.ts')).resolves.toBe(3)
  })

  it('never repeats a version', () => {
    const { api, sync } = setup()
    sync.update([file('1')])
    sync.update([])
    sync.update([file('1')])
    expect(api.openDocument.mock.calls.map(([, document]) => document.version)).toEqual([1, 2])
  })
})

describe('gate of the built-in providers', () => {
  it('silences TypeScript and JavaScript only while blocked', () => {
    const registered: { provideHover: () => unknown; name: string }[] = []
    const languages = {
      registerHoverProvider: (_selector: string, provider: (typeof registered)[number]) => {
        registered.push(provider)
      },
    }
    let isBlocked = false
    gateBuiltInProviders(languages, () => isBlocked)
    class Provider {
      name = 'built-in'
      private answer = 'hover'
      provideHover() {
        return this.answer
      }
    }
    languages.registerHoverProvider('typescript', new Provider())
    languages.registerHoverProvider('css', new Provider())
    const [typescript, css] = registered
    expect(typescript?.provideHover()).toBe('hover')
    isBlocked = true
    expect(typescript?.provideHover()).toBeUndefined()
    expect(typescript?.name).toBe('built-in')
    expect(css?.provideHover()).toBe('hover')
  })
})
