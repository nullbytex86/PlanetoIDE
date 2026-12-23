import { describe, expect, it } from 'vitest'
import {
  buildPreviewUrl,
  isPreviewInstanceId,
  normalizeTweak,
  parsePreviewToHostMessage,
} from '../../../src/shared/preview-protocol'
import {
  PREVIEW_PROTOCOL,
  PREVIEW_PROTOCOL_VERSION,
  TWEAK_DEFINITIONS,
  TWEAK_IDS,
} from '../../../src/shared/types'

const ID = 'abc-123'
const base = { protocol: PREVIEW_PROTOCOL, version: PREVIEW_PROTOCOL_VERSION, instanceId: ID }
const parse = (extra: object) => parsePreviewToHostMessage({ ...base, ...extra }, ID)

describe('parsePreviewToHostMessage', () => {
  it.each([
    { type: 'ready' },
    { type: 'fps', fps: 0 },
    { type: 'fps', fps: 59.9 },
    { type: 'fps', fps: 1000 },
    { type: 'state', status: 'running' },
    { type: 'state', status: 'paused' },
    { type: 'error', message: 'boom' },
  ])('accepts $type %o', (message) => {
    expect(parse(message)).toEqual({ ...base, ...message })
  })

  it('returns only the known fields', () => {
    expect(parse({ type: 'ready', extra: 'x' })).toEqual({ ...base, type: 'ready' })
  })

  it('truncates long error messages', () => {
    const result = parse({ type: 'error', message: 'x'.repeat(2000) })
    expect(result).toMatchObject({ message: 'x'.repeat(500) })
  })

  it.each([
    {},
    { type: 'configure' },
    { type: 'fps' },
    { type: 'fps', fps: '60' },
    { type: 'fps', fps: -1 },
    { type: 'fps', fps: 1001 },
    { type: 'fps', fps: Number.NaN },
    { type: 'fps', fps: Number.POSITIVE_INFINITY },
    { type: 'state', status: 'loading' },
    { type: 'state' },
    { type: 'error', message: 42 },
    { type: 'ready', protocol: 'other' },
    { type: 'ready', version: 2 },
    { type: 'ready', version: '1' },
    { type: 'ready', instanceId: 'another' },
  ])('rejects %o', (message) => {
    expect(parse(message)).toBeNull()
  })

  it.each([null, undefined, 'ready', 1, true, [], [base]])('rejects non-message %j', (data) => {
    expect(parsePreviewToHostMessage(data, ID)).toBeNull()
  })
})

describe('preview URL', () => {
  it('builds URLs for both environments', () => {
    expect(buildPreviewUrl('electron', ID)).toBe(
      `planeto-preview://starter/index.html?instance=${ID}`,
    )
    expect(buildPreviewUrl('browser', ID)).toBe(`/starter/index.html?instance=${ID}`)
    expect(isPreviewInstanceId(crypto.randomUUID())).toBe(true)
  })

  it.each(['', 'a b', 'a&b=1', '../x', 'x'.repeat(65)])('rejects instance id %j', (id) => {
    expect(isPreviewInstanceId(id)).toBe(false)
    expect(() => buildPreviewUrl('electron', id)).toThrow(TypeError)
  })
})

describe('normalizeTweak', () => {
  it('clamps, snaps and removes floating point noise', () => {
    expect(normalizeTweak('speed', 99)).toBe(3)
    expect(normalizeTweak('speed', -1)).toBe(0)
    expect(normalizeTweak('glowIntensity', 0.14)).toBe(0.15)
    expect(normalizeTweak('complexity', 2.6)).toBe(3)
    expect(normalizeTweak('particleCount', 424)).toBe(400)
  })

  it('keeps defaults and limits stable for every tweak', () => {
    for (const id of TWEAK_IDS) {
      const { min, max, default: fallback } = TWEAK_DEFINITIONS[id]
      expect(normalizeTweak(id, fallback)).toBe(fallback)
      expect(normalizeTweak(id, min)).toBe(min)
      expect(normalizeTweak(id, max)).toBe(max)
      expect(normalizeTweak(id, Number.NaN)).toBe(fallback)
      expect(normalizeTweak(id, Number.POSITIVE_INFINITY)).toBe(fallback)
    }
  })
})
