import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const KEY = 'planeto.ai.promptHistory'
const stored = new Map<string, string>()

beforeEach(() => {
  stored.clear()
  vi.resetModules()
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    },
  })
})

afterEach(() => vi.unstubAllGlobals())

async function loadStore() {
  const { createAiStore, HISTORY_TEXT_LIMIT } = await import('../../../src/renderer/state/aiStore')
  const { createDemoAiProvider } = await import('../../../src/renderer/mocks/ai')
  const store = createAiStore(createDemoAiProvider({ stepMs: 0 }))
  await vi.waitFor(() => expect(store.getState().selectedModelId).not.toBeNull())
  return { store, limit: HISTORY_TEXT_LIMIT }
}

describe('AI prompt history', () => {
  it('drops entries whose timestamp is not a valid date', async () => {
    stored.set(
      KEY,
      JSON.stringify([
        { id: 'a', text: 'huge', timestamp: 1e300 },
        { id: 'b', text: 'negative', timestamp: -1e300 },
        { id: 'c', text: 'kept', timestamp: 0 },
      ]),
    )
    const { store } = await loadStore()
    expect(store.getState().promptHistory.map((entry) => entry.id)).toEqual(['c'])
  })

  it('caps the length of loaded entries', async () => {
    stored.set(KEY, JSON.stringify([{ id: 'a', text: 'x'.repeat(10_000), timestamp: 1 }]))
    const { store, limit } = await loadStore()
    expect(store.getState().promptHistory[0]?.text).toHaveLength(limit)
  })

  it('saves a long prompt shortened while keeping the full text for the request', async () => {
    const { store, limit } = await loadStore()
    const prompt = 'y'.repeat(limit + 1)
    await store.getState().send(prompt)
    await store.getState().send(prompt)
    const saved = JSON.parse(stored.get(KEY) ?? '[]') as { text: string }[]
    expect(saved).toHaveLength(1)
    expect(saved[0]?.text).toHaveLength(limit)
    expect(store.getState().messages[0]?.content).toBe(prompt)
  })

  it('removes saved prompts when cleared', async () => {
    const { store } = await loadStore()
    await store.getState().send('hello')
    store.getState().clearHistory()
    expect(stored.get(KEY)).toBe('[]')
  })
})
