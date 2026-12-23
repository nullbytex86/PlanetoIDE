// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The demo provider without its pauses.
vi.mock('../../../src/renderer/mocks/ai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../src/renderer/mocks/ai')>()
  return { ...actual, createDemoAiProvider: () => actual.createDemoAiProvider({ stepMs: 0 }) }
})

beforeEach(() => vi.resetModules())
afterEach(cleanup)

async function renderAssistant() {
  const { AiAssistant } = await import('../../../src/renderer/features/ai/AiAssistant')
  const { useAiStore } = await import('../../../src/renderer/state/aiStore')
  const onToggleFocus = vi.fn()
  const onClose = vi.fn()
  render(createElement(AiAssistant, { isFocused: false, onToggleFocus, onClose }))
  await waitFor(() => expect(useAiStore.getState().selectedModelId).not.toBeNull())
  return { store: useAiStore, onToggleFocus, onClose }
}

const prompt = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Prompt' })

describe('AI assistant', () => {
  it('lists unconnected providers as plain text', async () => {
    await renderAssistant()
    const list = screen.getByRole('list', { name: 'Other providers' })
    const rows = within(list).getAllByRole('listitem')
    expect(rows.map((row) => row.textContent)).toEqual([
      'ClaudeNot connected',
      'ChatGPTNot connected',
      'GeminiNot connected',
      'Bring Your Own KeyNot connected',
    ])
    expect(list.querySelectorAll('button, a, input, select, [tabindex]')).toHaveLength(0)
  })

  it('sends a prompt, shows the reply and keeps focus after the decision', async () => {
    const { store } = await renderAssistant()
    expect(screen.queryByRole('textbox', { name: 'Follow-up message' })).toBeNull()

    fireEvent.change(prompt(), { target: { value: 'orbit' } })
    fireEvent.keyDown(prompt(), { key: 'Enter', ctrlKey: true })
    const accept = await screen.findByRole('button', { name: /^Accept proposal/ })
    await screen.findByRole('listitem', { name: 'Reply' })
    await waitFor(() => expect(store.getState().running).toBe(false))
    expect(prompt().value).toBe('')

    fireEvent.click(accept)
    expect(screen.queryByRole('button', { name: /^Accept proposal/ })).toBeNull()
    expect(document.activeElement?.getAttribute('aria-label')).toBe(
      'Proposed change (sample), accepted',
    )
  })

  it('sends a follow-up from its own field', async () => {
    const { store } = await renderAssistant()
    await store.getState().send('first')
    const field = await screen.findByRole<HTMLInputElement>('textbox', {
      name: 'Follow-up message',
    })
    fireEvent.change(prompt(), { target: { value: 'unsent draft' } })
    fireEvent.change(field, { target: { value: 'second' } })
    fireEvent.submit(field)

    expect(store.getState().lastPrompt).toBe('second')
    expect(field.value).toBe('')
    expect(prompt().value).toBe('unsent draft')
    store.getState().stop()
  })

  it('focuses the prompt on request and reports header actions', async () => {
    const { store, onToggleFocus, onClose } = await renderAssistant()
    store.getState().reusePrompt('again')
    await waitFor(() => expect(document.activeElement).toBe(prompt()))
    expect(prompt().value).toBe('again')

    fireEvent.click(screen.getByRole('button', { name: 'Enter AI Focus' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close AI assistant' }))
    expect(onToggleFocus).toHaveBeenCalledOnce()
    expect(onClose).toHaveBeenCalledOnce()
  })
})
