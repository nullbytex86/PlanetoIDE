import { describe, expect, it } from 'vitest'
import { isValidProviderId } from '../../../src/main/ai/client'
import { PROVIDER_CATALOG } from '../../../src/main/ai/secrets'

describe('AI providers catalog and validation', () => {
  it('lists cloud and local providers including Claude, GPT, Gemini, Copilot, Ollama and Lemonade', () => {
    const ids = PROVIDER_CATALOG.map((p) => p.id)
    expect(ids).toEqual(
      expect.arrayContaining([
        'anthropic',
        'openai',
        'gemini',
        'copilot',
        'openrouter',
        'deepseek',
        'mistral',
        'xai',
        'ollama',
        'lmstudio',
        'lemonade',
        'custom',
      ]),
    )
    expect(isValidProviderId('anthropic')).toBe(true)
    expect(isValidProviderId('ollama')).toBe(true)
    expect(isValidProviderId('unknown-provider')).toBe(false)
  })
})
