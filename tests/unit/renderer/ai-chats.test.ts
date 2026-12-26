// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// xterm needs a canvas, which jsdom does not have.
vi.mock('@xterm/xterm', () => ({
  Terminal: class {
    loadAddon() {}
    open() {}
    onData() {}
    attachCustomKeyEventHandler() {}
    focus() {}
    write() {}
    writeln() {}
    dispose() {}
  },
}))
vi.mock('@xterm/addon-fit', () => ({
  FitAddon: class {
    fit() {}
  },
}))

let started = 0
const startCli = vi.fn(() => {
  started += 1
  return Promise.resolve({
    ok: true,
    value: {
      sessionId: `s${started}`,
      providerId: 'gemini',
      label: 'Antigravity CLI (Gemini)',
      cwd: '/',
    },
  })
})

vi.mock('../../../src/renderer/services/planeto', () => ({
  planeto: {
    ai: {
      listProviders: () => Promise.resolve({ ok: true, value: [] }),
      listClis: () =>
        Promise.resolve({
          ok: true,
          value: [{ providerId: 'gemini', command: 'agy', installed: true }],
        }),
      startCli,
      closeCli: () => Promise.resolve({ ok: true }),
      resizeCli: () => Promise.resolve({ ok: true }),
      writeCli: () => Promise.resolve({ ok: true }),
      onCliData: () => () => undefined,
      onCliExit: () => () => undefined,
    },
  },
}))

beforeEach(() => {
  vi.resetModules()
  startCli.mockClear()
  started = 0
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const openChats = () => within(screen.getByRole('list', { name: 'Open chats' }))

describe('AI chats', () => {
  it('returns to a chat left with the back arrow and switches between chats', async () => {
    const { AiModelsPanel } = await import('../../../src/renderer/features/ai/AiModelsPanel')
    render(createElement(AiModelsPanel, {}))

    fireEvent.click(await screen.findByRole('button', { name: 'Open CLI' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Providers' }))
    fireEvent.click(openChats().getByRole('button', { name: 'Antigravity CLI (Gemini)' }))
    expect(startCli).toHaveBeenCalledTimes(1)

    fireEvent.click(button('New chat'))
    await screen.findByRole('button', { name: 'Antigravity CLI (Gemini) 2' })
    fireEvent.click(button('Providers'))
    expect(openChats().getAllByRole('listitem')).toHaveLength(2)

    // The provider row goes back to the chat viewed last, not to a new one.
    fireEvent.click(openChats().getByRole('button', { name: 'Antigravity CLI (Gemini)' }))
    fireEvent.click(button('Providers'))
    fireEvent.click(button(/^Gemini/))
    expect(button('Providers')).toBeTruthy()
    expect(startCli).toHaveBeenCalledTimes(2)
  })
})
