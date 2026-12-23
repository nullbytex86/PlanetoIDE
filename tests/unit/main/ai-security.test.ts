import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AiProviderStatus } from '@shared/ai'
import { canCarryKey, changesServer } from '@shared/ai-url'
import { fetchProviderModels } from '../../../src/main/ai/client'
import { AiSecretStore } from '../../../src/main/ai/secrets'

vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (text: string) => Buffer.from(text),
    decryptString: (data: Buffer) => data.toString(),
  },
}))

const status = (patch: Partial<AiProviderStatus>): AiProviderStatus => ({
  id: 'openai',
  name: 'OpenAI',
  shortName: 'OpenAI',
  kind: 'cloud',
  requiresKey: true,
  baseUrl: 'https://api.openai.com/v1',
  defaultModel: '',
  hasKey: true,
  connected: true,
  ...patch,
})

afterEach(() => vi.unstubAllGlobals())

describe('where an API key may go', () => {
  it('allows HTTPS and plain HTTP to this computer only', () => {
    expect(canCarryKey('https://example.com/v1')).toBe(true)
    expect(canCarryKey('http://localhost:1234/v1')).toBe(true)
    expect(canCarryKey('http://127.0.0.1/v1')).toBe(true)
    expect(canCarryKey('http://[::1]:8000')).toBe(true)
    expect(canCarryKey('http://example.com/v1')).toBe(false)
    expect(canCarryKey('http://localhost.example.com')).toBe(false)
    expect(canCarryKey('file:///c:/x')).toBe(false)
    expect(canCarryKey('not a url')).toBe(false)
  })

  it('notices a different server, not a different path', () => {
    expect(changesServer('https://a.test/v1', 'https://a.test/v2')).toBe(false)
    expect(changesServer('https://a.test/v1', 'https://b.test/v1')).toBe(true)
    expect(changesServer('https://a.test', 'http://a.test')).toBe(true)
    expect(changesServer('https://a.test', '')).toBe(true)
    // A key saved before there was an address is not sent to the first one that appears.
    expect(changesServer('', 'https://a.test')).toBe(true)
    expect(changesServer('', '')).toBe(false)
  })

  it('sends nothing to a plain HTTP server when there is a key', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(
      fetchProviderModels(status({ baseUrl: 'http://example.com/v1' }), 'secret'),
    ).rejects.toThrow(/HTTPS/)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('keeps the Gemini key out of the address and follows no redirect', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"models":[]}'))
    vi.stubGlobal('fetch', fetchMock)
    await fetchProviderModels(status({ id: 'gemini', baseUrl: 'https://g.test/v1' }), 'secret')
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://g.test/v1/models')
    expect(init.redirect).toBe('error')
    expect(init.headers).toEqual({ 'x-goog-api-key': 'secret' })
  })
})

describe('a saved key and its server', () => {
  it('never comes with another server, even while the address is being saved', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'planeto-ai-'))
    try {
      const store = new AiSecretStore(dir)
      await store.save({ id: 'openai', apiKey: 'secret' })
      const saving = store.save({ id: 'openai', baseUrl: 'https://other.test/v1' })
      const read = store.credentials('openai')
      await saving
      expect(await read).toMatchObject({
        status: { baseUrl: 'https://other.test/v1' },
        key: null,
      })
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
