import { beforeEach, describe, expect, it, vi } from 'vitest'

async function load() {
  vi.resetModules()
  const { useExplorerCommandStore } =
    await import('../../../src/renderer/state/explorerCommandStore')
  const { takeCreateRequest } =
    await import('../../../src/renderer/features/explorer/commandRequest')
  const state = () => useExplorerCommandStore.getState()
  return { state, take: () => takeCreateRequest(state().request) }
}

describe('explorer create requests', () => {
  let explorer: Awaited<ReturnType<typeof load>>
  beforeEach(async () => {
    explorer = await load()
  })

  it('has nothing to do before a request', () => {
    expect(explorer.take()).toBeNull()
  })

  it('runs a request made before the explorer looked, exactly once', () => {
    explorer.state().startCreate('file')
    expect(explorer.take()).toBe('file')
    // What a remounted explorer sees.
    expect(explorer.take()).toBeNull()
  })

  it('runs a repeated request again', () => {
    explorer.state().startCreate('directory')
    expect(explorer.take()).toBe('directory')
    explorer.state().startCreate('directory')
    expect(explorer.take()).toBe('directory')
  })
})
