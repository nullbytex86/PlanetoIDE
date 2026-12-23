/**
 * Live Preview URL contract and runtime validation. Pure functions, no dependencies.
 * FROZEN: change only through a CONTRACT CHANGE REQUEST.
 *
 * The iframe has an opaque origin, so neither side can rely on an origin alone:
 * - host accepts a message only if `event.source === iframe.contentWindow`, `event.origin === 'null'`
 *   and `parsePreviewToHostMessage` succeeds; it posts with target origin `'*'`;
 * - preview accepts a message only if `event.source === window.parent` and protocol, version and
 *   instance id match; it posts to `window.parent` with target origin `'*'`.
 * Therefore messages must never carry secrets or user data.
 */
import {
  PREVIEW_PROTOCOL,
  PREVIEW_PROTOCOL_VERSION,
  TWEAK_DEFINITIONS,
  type PreviewToHostMessage,
  type TweakId,
} from './types'

/** Custom scheme registered by main, without `://`. */
export const PREVIEW_SCHEME = 'planeto-preview'

/** The only host the scheme serves. */
export const PREVIEW_DEMO_HOST = 'starter'

export const PREVIEW_URLS = {
  electron: `${PREVIEW_SCHEME}://${PREVIEW_DEMO_HOST}/index.html`,
  /** Same-origin path for the browser fallback, when `window.planeto` is undefined. */
  browser: `/${PREVIEW_DEMO_HOST}/index.html`,
} as const

/** Query parameter through which the preview learns its instance id. */
export const PREVIEW_INSTANCE_PARAM = 'instance'

const INSTANCE_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/
const MAX_FPS = 1000
const MAX_ERROR_LENGTH = 500

/** `crypto.randomUUID()` produces a valid id. */
export function isPreviewInstanceId(value: unknown): value is string {
  return typeof value === 'string' && INSTANCE_ID_PATTERN.test(value)
}

/** Value for `iframe.src`. Throws on a malformed id, which is a programming error. */
export function buildPreviewUrl(
  environment: keyof typeof PREVIEW_URLS,
  instanceId: string,
): string {
  if (!isPreviewInstanceId(instanceId)) throw new TypeError('Invalid preview instance id')
  return `${PREVIEW_URLS[environment]}?${PREVIEW_INSTANCE_PARAM}=${instanceId}`
}

/** Clamps to the allowed range and snaps to the step; a non-finite value becomes the default. */
export function normalizeTweak(id: TweakId, value: number): number {
  const { min, max, step, default: fallback } = TWEAK_DEFINITIONS[id]
  if (!Number.isFinite(value)) return fallback
  const clamped = Math.min(max, Math.max(min, value))
  const snapped = min + Math.round((clamped - min) / step) * step
  // Removes floating point noise such as 0.15000000000000002.
  return Number(snapped.toFixed(6))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/**
 * Validates untrusted `MessageEvent.data`. Returns a fresh object holding only the known fields,
 * or `null` when the message is malformed or belongs to another protocol, version or instance.
 */
export function parsePreviewToHostMessage(
  data: unknown,
  expectedInstanceId: string,
): PreviewToHostMessage | null {
  if (
    !isRecord(data) ||
    data.protocol !== PREVIEW_PROTOCOL ||
    data.version !== PREVIEW_PROTOCOL_VERSION ||
    data.instanceId !== expectedInstanceId
  ) {
    return null
  }

  const base = {
    protocol: PREVIEW_PROTOCOL,
    version: PREVIEW_PROTOCOL_VERSION,
    instanceId: expectedInstanceId,
  } as const

  switch (data.type) {
    case 'ready':
      return { ...base, type: 'ready' }
    case 'fps': {
      const { fps } = data
      return typeof fps === 'number' && fps >= 0 && fps <= MAX_FPS
        ? { ...base, type: 'fps', fps }
        : null
    }
    case 'state': {
      const { status } = data
      return status === 'running' || status === 'paused' ? { ...base, type: 'state', status } : null
    }
    case 'error': {
      const { message } = data
      return typeof message === 'string'
        ? { ...base, type: 'error', message: message.slice(0, MAX_ERROR_LENGTH) }
        : null
    }
    default:
      return null
  }
}
