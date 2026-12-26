import { describe, expect, it } from 'vitest'
import { buildPreviewCsp, buildRendererCsp } from '../../../src/main/core/csp'

function directives(csp: string): Map<string, string[]> {
  return new Map(
    csp.split('; ').map((part) => {
      const [name = '', ...sources] = part.split(' ')
      return [name, sources]
    }),
  )
}

describe('buildRendererCsp', () => {
  it('is restrictive in production', () => {
    const csp = buildRendererCsp()
    const map = directives(csp)
    expect(map.get('default-src')).toEqual(["'self'"])
    expect(map.get('script-src')).toEqual(["'self'"])
    expect(map.get('connect-src')).toEqual(["'self'", 'http://localhost:19006'])
    expect(map.get('frame-src')).toEqual(['planeto-preview://project', 'http://localhost:19006'])
    expect(map.get('object-src')).toEqual(["'none'"])
    expect(csp).not.toContain('unsafe-eval')
    expect(csp).not.toContain('*')
  })

  it('adds only the preamble and the HMR socket in development', () => {
    const map = directives(buildRendererCsp(new URL('http://localhost:5173')))
    expect(map.get('script-src')).toEqual(["'self'", "'unsafe-inline'"])
    expect(map.get('connect-src')).toEqual([
      "'self'",
      'http://localhost:19006',
      'ws://localhost:5173',
    ])
    const secure = directives(buildRendererCsp(new URL('https://localhost:5173')))
    expect(secure.get('connect-src')).toContain('wss://localhost:5173')
  })
})

describe('buildPreviewCsp', () => {
  it('keeps the page sandboxed, away from the IDE and from unencrypted hosts', () => {
    const csp = buildPreviewCsp()
    const map = directives(csp)
    expect(map.get('default-src')).toEqual(['planeto-preview://project'])
    // Never the whole scheme.
    expect(csp).not.toMatch(/planeto-preview:(?!\/\/project)/)
    const loads = csp.replace(/frame-ancestors[^;]*;/, '')
    expect(loads).not.toMatch(/ (app:|http:|ws:|\*)/)
    for (const name of ['frame-src', 'object-src', 'form-action']) {
      expect(map.get(name)).toEqual(["'none'"])
    }
    expect(map.get('frame-ancestors')).toEqual(['app://renderer'])
    expect(map.get('sandbox')).toEqual(['allow-scripts'])
  })

  it('allows the dev server as embedder', () => {
    const map = directives(buildPreviewCsp(new URL('http://localhost:5173/')))
    expect(map.get('frame-ancestors')).toEqual(['http://localhost:5173'])
  })
})
