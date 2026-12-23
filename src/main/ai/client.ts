import type {
  AiDiscoveredModel,
  AiProviderId,
  AiProviderSendRequest,
  AiProviderStatus,
} from '@shared/ai'
import { canCarryKey } from '@shared/ai-url'

const TIMEOUT_MS = 15_000

function trimSlash(url: string): string {
  return url.replace(/\/+$/, '')
}

/** A redirect could take the key to another server, so none is followed. */
function send(url: string, init: RequestInit): Promise<Response> {
  return fetch(url, { ...init, redirect: 'error' })
}

function requireSafeAddress(base: string, apiKey: string | null): void {
  if (apiKey && !canCarryKey(base)) {
    throw new Error('An API key is only sent over HTTPS, or to a server on this computer.')
  }
}

export async function fetchProviderModels(
  status: AiProviderStatus,
  apiKey: string | null,
): Promise<readonly AiDiscoveredModel[]> {
  if (status.id === 'copilot') {
    throw new Error('GitHub Copilot requires official Copilot SDK authorization.')
  }
  const base = trimSlash(status.baseUrl)
  if (!base) throw new Error('Base URL is not configured.')
  if (status.requiresKey && !apiKey) throw new Error('API key is not configured.')
  requireSafeAddress(base, apiKey)

  const signal = AbortSignal.timeout(TIMEOUT_MS)

  if (status.id === 'ollama') {
    const res = await send(`${base}/api/tags`, { signal })
    if (!res.ok) throw new Error(`Ollama returned HTTP ${res.status}.`)
    const data = (await res.json()) as { models?: { name: string }[] }
    return (data.models ?? []).map((m) => ({ id: m.name, label: m.name, providerId: 'ollama' }))
  }

  if (status.id === 'gemini') {
    const res = await send(`${base}/models`, {
      signal,
      headers: { 'x-goog-api-key': apiKey ?? '' },
    })
    if (!res.ok) throw new Error(`Gemini returned HTTP ${res.status}.`)
    const data = (await res.json()) as {
      models?: { name: string; displayName?: string }[]
    }
    return (data.models ?? [])
      .filter((m) => m.name.includes('gemini'))
      .map((m) => {
        const id = m.name.replace(/^models\//, '')
        return { id, label: m.displayName ?? id, providerId: 'gemini' }
      })
  }

  if (status.id === 'anthropic') {
    const res = await send(`${base}/models`, {
      signal,
      headers: {
        'x-api-key': apiKey ?? '',
        'anthropic-version': '2023-06-01',
      },
    })
    if (!res.ok) throw new Error(`Anthropic returned HTTP ${res.status}.`)
    const data = (await res.json()) as { data?: { id: string; display_name?: string }[] }
    return (data.data ?? []).map((m) => ({
      id: m.id,
      label: m.display_name ?? m.id,
      providerId: 'anthropic',
    }))
  }

  // OpenAI-compatible (/models)
  const headers: Record<string, string> = {}
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`
  const res = await send(`${base}/models`, { signal, headers })
  if (!res.ok) throw new Error(`${status.name} returned HTTP ${res.status}.`)
  const data = (await res.json()) as { data?: { id: string }[] }
  return (data.data ?? []).slice(0, 120).map((m) => ({
    id: m.id,
    label: m.id,
    providerId: status.id,
  }))
}

async function readLines(
  body: ReadableStream<Uint8Array>,
  onLine: (line: string) => void,
): Promise<void> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let idx = buffer.indexOf('\n')
    while (idx >= 0) {
      onLine(buffer.slice(0, idx).trim())
      buffer = buffer.slice(idx + 1)
      idx = buffer.indexOf('\n')
    }
  }
  if (buffer.trim()) onLine(buffer.trim())
}

export async function streamProviderMessage(
  status: AiProviderStatus,
  apiKey: string | null,
  request: AiProviderSendRequest,
  signal: AbortSignal,
  onChunk: (text: string) => void,
): Promise<void> {
  if (status.id === 'copilot') {
    throw new Error('GitHub Copilot requires official Copilot SDK authorization.')
  }
  const base = trimSlash(status.baseUrl)
  if (!base) throw new Error('Base URL is not configured.')
  if (status.requiresKey && !apiKey) throw new Error('API key is not configured.')
  requireSafeAddress(base, apiKey)

  const modePrompt = `You are Planeto AI running in ${request.mode.toUpperCase()} mode inside PlanetoIDE.`
  const systemText = request.systemPrompt ? `${modePrompt}\n\n${request.systemPrompt}` : modePrompt

  if (status.id === 'anthropic') {
    const res = await send(`${base}/messages`, {
      method: 'POST',
      signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey ?? '',
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: request.modelId,
        max_tokens: 4096,
        stream: true,
        system: systemText,
        messages: request.messages.map((m) => ({ role: m.role, content: m.content })),
      }),
    })
    if (!res.ok || !res.body) throw new Error(`Anthropic returned HTTP ${res.status}.`)
    await readLines(res.body, (line) => {
      if (!line.startsWith('data:')) return
      const payload = line.slice(5).trim()
      if (!payload || payload === '[DONE]') return
      try {
        const parsed = JSON.parse(payload) as {
          type?: string
          delta?: { type?: string; text?: string }
        }
        if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
          onChunk(parsed.delta.text)
        }
      } catch {
        // Ignore partial SSE metadata frames.
      }
    })
    return
  }

  if (status.id === 'gemini') {
    const url = `${base}/models/${encodeURIComponent(request.modelId)}:streamGenerateContent?alt=sse`
    const res = await send(url, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey ?? '' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemText }] },
        contents: request.messages.map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
      }),
    })
    if (!res.ok || !res.body) throw new Error(`Gemini returned HTTP ${res.status}.`)
    await readLines(res.body, (line) => {
      if (!line.startsWith('data:')) return
      const payload = line.slice(5).trim()
      if (!payload) return
      try {
        const parsed = JSON.parse(payload) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[]
        }
        const text = parsed.candidates?.[0]?.content?.parts?.[0]?.text
        if (text) onChunk(text)
      } catch {
        // Ignore non-JSON frames.
      }
    })
    return
  }

  if (status.id === 'ollama') {
    const res = await send(`${base}/api/chat`, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: request.modelId,
        stream: true,
        messages: [
          { role: 'system', content: systemText },
          ...request.messages.map((m) => ({ role: m.role, content: m.content })),
        ],
      }),
    })
    if (!res.ok || !res.body) throw new Error(`Ollama returned HTTP ${res.status}.`)
    await readLines(res.body, (line) => {
      try {
        const parsed = JSON.parse(line) as { message?: { content?: string } }
        if (parsed.message?.content) onChunk(parsed.message.content)
      } catch {
        // Ignore non-JSON lines.
      }
    })
    return
  }

  // OpenAI-compatible (/chat/completions)
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`
  const res = await send(`${base}/chat/completions`, {
    method: 'POST',
    signal,
    headers,
    body: JSON.stringify({
      model: request.modelId,
      stream: true,
      messages: [
        { role: 'system', content: systemText },
        ...request.messages.map((m) => ({ role: m.role, content: m.content })),
      ],
    }),
  })
  if (!res.ok || !res.body) throw new Error(`${status.name} returned HTTP ${res.status}.`)
  await readLines(res.body, (line) => {
    if (!line.startsWith('data:')) return
    const payload = line.slice(5).trim()
    if (!payload || payload === '[DONE]') return
    try {
      const parsed = JSON.parse(payload) as {
        choices?: { delta?: { content?: string } }[]
      }
      const text = parsed.choices?.[0]?.delta?.content
      if (text) onChunk(text)
    } catch {
      // Ignore keepalive frames.
    }
  })
}

export function isValidProviderId(value: unknown): value is AiProviderId {
  return (
    typeof value === 'string' &&
    [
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
    ].includes(value)
  )
}
