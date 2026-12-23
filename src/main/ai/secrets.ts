import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { safeStorage } from 'electron'
import type { AiProviderId, AiProviderSaveInput, AiProviderStatus } from '@shared/ai'
import { changesServer } from '@shared/ai-url'

export interface ProviderMeta {
  readonly id: AiProviderId
  readonly name: string
  readonly shortName: string
  readonly kind: 'cloud' | 'local'
  readonly requiresKey: boolean
  readonly defaultBaseUrl: string
  readonly note?: string
}

export const PROVIDER_CATALOG: readonly ProviderMeta[] = [
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    shortName: 'Claude',
    kind: 'cloud',
    requiresKey: true,
    defaultBaseUrl: 'https://api.anthropic.com/v1',
  },
  {
    id: 'openai',
    name: 'OpenAI GPT',
    shortName: 'GPT',
    kind: 'cloud',
    requiresKey: true,
    defaultBaseUrl: 'https://api.openai.com/v1',
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    shortName: 'Gemini',
    kind: 'cloud',
    requiresKey: true,
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
  },
  {
    id: 'copilot',
    name: 'GitHub Copilot',
    shortName: 'Copilot',
    kind: 'cloud',
    requiresKey: true,
    defaultBaseUrl: 'https://api.githubcopilot.com',
    note: 'Requires official GitHub Copilot SDK / OAuth authorization.',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    shortName: 'OpenRouter',
    kind: 'cloud',
    requiresKey: true,
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    shortName: 'DeepSeek',
    kind: 'cloud',
    requiresKey: true,
    defaultBaseUrl: 'https://api.deepseek.com/v1',
  },
  {
    id: 'mistral',
    name: 'Mistral',
    shortName: 'Mistral',
    kind: 'cloud',
    requiresKey: true,
    defaultBaseUrl: 'https://api.mistral.ai/v1',
  },
  {
    id: 'xai',
    name: 'xAI Grok',
    shortName: 'Grok',
    kind: 'cloud',
    requiresKey: true,
    defaultBaseUrl: 'https://api.x.ai/v1',
  },
  {
    id: 'ollama',
    name: 'Ollama (Local)',
    shortName: 'Ollama',
    kind: 'local',
    requiresKey: false,
    defaultBaseUrl: 'http://localhost:11434',
  },
  {
    id: 'lmstudio',
    name: 'LM Studio (Local)',
    shortName: 'LM Studio',
    kind: 'local',
    requiresKey: false,
    defaultBaseUrl: 'http://localhost:1234/v1',
  },
  {
    id: 'lemonade',
    name: 'Lemonade (Local)',
    shortName: 'Lemonade',
    kind: 'local',
    requiresKey: false,
    defaultBaseUrl: 'http://localhost:8000/api/v1',
  },
  {
    id: 'custom',
    name: 'Custom OpenAI-Compatible',
    shortName: 'Custom',
    kind: 'cloud',
    requiresKey: true,
    defaultBaseUrl: '',
  },
]

interface StoredConfig {
  readonly baseUrls: Record<string, string>
  readonly defaultModels: Record<string, string>
}

export class AiSecretStore {
  private readonly configPath: string
  private readonly secretsPath: string
  private readonly memoryKeys = new Map<AiProviderId, string>()
  private config: StoredConfig = { baseUrls: {}, defaultModels: {} }
  private encryptedKeys: Record<string, string> = {}
  private loading: Promise<void> | null = null
  private queue: Promise<unknown> = Promise.resolve()

  constructor(private readonly userDataDir: string) {
    this.configPath = join(userDataDir, 'ai-config.json')
    this.secretsPath = join(userDataDir, 'ai-secrets.json')
  }

  ensureLoaded(): Promise<void> {
    this.loading ??= this.load()
    return this.loading
  }

  private async load(): Promise<void> {
    try {
      const raw = JSON.parse(await readFile(this.configPath, 'utf8')) as Partial<StoredConfig>
      this.config = {
        baseUrls: typeof raw.baseUrls === 'object' && raw.baseUrls ? raw.baseUrls : {},
        defaultModels:
          typeof raw.defaultModels === 'object' && raw.defaultModels ? raw.defaultModels : {},
      }
    } catch {
      this.config = { baseUrls: {}, defaultModels: {} }
    }
    try {
      const raw = JSON.parse(await readFile(this.secretsPath, 'utf8')) as Record<string, string>
      this.encryptedKeys = typeof raw === 'object' && raw ? raw : {}
    } catch {
      this.encryptedKeys = {}
    }
  }

  private async persist(): Promise<void> {
    await mkdir(this.userDataDir, { recursive: true })
    await writeFile(this.configPath, JSON.stringify(this.config, null, 2), 'utf8')
    await writeFile(this.secretsPath, JSON.stringify(this.encryptedKeys, null, 2), 'utf8')
  }

  async setKey(id: AiProviderId, key: string): Promise<void> {
    await this.ensureLoaded()
    const trimmed = key.trim()
    if (!trimmed) return this.clearKey(id)
    this.memoryKeys.set(id, trimmed)
    if (safeStorage.isEncryptionAvailable()) {
      this.encryptedKeys[id] = safeStorage.encryptString(trimmed).toString('base64')
      await this.persist()
    } else if (this.encryptedKeys[id] !== undefined) {
      // The older saved key must not come back after a restart.
      this.encryptedKeys = Object.fromEntries(
        Object.entries(this.encryptedKeys).filter(([other]) => other !== id),
      )
      await this.persist()
    }
  }

  async clearKey(id: AiProviderId): Promise<void> {
    await this.ensureLoaded()
    this.memoryKeys.delete(id)
    const next: Record<string, string> = {}
    for (const [k, v] of Object.entries(this.encryptedKeys)) {
      if (k !== id) next[k] = v
    }
    this.encryptedKeys = next
    await this.persist()
  }

  async getKey(id: AiProviderId): Promise<string | null> {
    await this.ensureLoaded()
    const mem = this.memoryKeys.get(id)
    if (mem) return mem
    const enc = this.encryptedKeys[id]
    if (!enc || !safeStorage.isEncryptionAvailable()) return null
    try {
      const plain = safeStorage.decryptString(Buffer.from(enc, 'base64'))
      this.memoryKeys.set(id, plain)
      return plain
    } catch {
      return null
    }
  }

  async hasKey(id: AiProviderId): Promise<boolean> {
    return (await this.getKey(id)) !== null
  }

  async setSettings(id: AiProviderId, baseUrl?: string, defaultModel?: string): Promise<void> {
    await this.ensureLoaded()
    if (baseUrl !== undefined) this.config.baseUrls[id] = baseUrl.trim()
    if (defaultModel !== undefined) this.config.defaultModels[id] = defaultModel.trim()
    await this.persist()
  }

  /** One at a time, so that nobody reads a new address together with the previous key. */
  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task)
    this.queue = result.catch(() => undefined)
    return result
  }

  /** The address and the key that belongs to it, read together. */
  credentials(id: AiProviderId): Promise<{ status: AiProviderStatus; key: string | null }> {
    return this.exclusive(async () => ({
      status: await this.statusOf(id),
      key: await this.getKey(id),
    }))
  }

  save(input: AiProviderSaveInput): Promise<AiProviderStatus> {
    return this.exclusive(async () => {
      const before = await this.statusOf(input.id)
      const meta = PROVIDER_CATALOG.find((p) => p.id === input.id)
      const after =
        input.baseUrl === undefined
          ? before.baseUrl
          : input.baseUrl.trim() || (meta?.defaultBaseUrl ?? '')
      // A key belongs to the server it was entered for. It goes before the new address is written.
      if (changesServer(before.baseUrl, after)) await this.clearKey(input.id)
      await this.setSettings(input.id, input.baseUrl, input.defaultModel)
      if (input.apiKey !== undefined) await this.setKey(input.id, input.apiKey)
      return this.statusOf(input.id)
    })
  }

  async statusOf(id: AiProviderId): Promise<AiProviderStatus> {
    await this.ensureLoaded()
    const meta = PROVIDER_CATALOG.find((p) => p.id === id)
    if (!meta) throw new Error(`Unknown provider: ${id}`)
    const hasKey = await this.hasKey(id)
    const baseUrl = this.config.baseUrls[id] || meta.defaultBaseUrl
    const defaultModel = this.config.defaultModels[id] ?? ''
    const connected = id !== 'copilot' && (meta.requiresKey ? hasKey : baseUrl.length > 0)
    return {
      id: meta.id,
      name: meta.name,
      shortName: meta.shortName,
      kind: meta.kind,
      requiresKey: meta.requiresKey,
      baseUrl,
      defaultModel,
      hasKey,
      connected,
      ...(meta.note ? { note: meta.note } : {}),
    }
  }

  async listStatuses(): Promise<readonly AiProviderStatus[]> {
    return Promise.all(PROVIDER_CATALOG.map((meta) => this.statusOf(meta.id)))
  }
}
