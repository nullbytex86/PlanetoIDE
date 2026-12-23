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
    expect(map.get('connect-src')).toEqual(["'self'"])
    expect(map.get('frame-src')).toEqual(['planeto-preview://starter'])
    expect(map.get('object-src')).toEqual(["'none'"])
    expect(csp).not.toContain('unsafe-eval')
    expect(csp).not.toContain('*')
  })

  it('adds only the preamble and the HMR socket in development', () => {
    const map = directives(buildRendererCsp(new URL('http://localhost:5173')))
    expect(map.get('script-src')).toEqual(["'self'", "'unsafe-inline'"])
    expect(map.get('connect-src')).toEqual(["'self'", 'ws://localhost:5173'])
    const secure = directives(buildRendererCsp(new URL('https://localhost:5173')))
    expect(secure.get('connect-src')).toContain('wss://localhost:5173')
  })
})

describe('buildPreviewCsp', () => {
  it('forbids network and inline code and stays sandboxed', () => {
    const csp = buildPreviewCsp()
    const map = directives(csp)
    expect(map.get('default-src')).toEqual(["'none'"])
    expect(map.get('script-src')).toEqual(['planeto-preview://starter'])
    // Never the whole scheme.
    expect(csp).not.toMatch(/planeto-preview:(?!\/\/starter)/)
    expect(map.get('connect-src')).toEqual(["'none'"])
    expect(map.get('frame-ancestors')).toEqual(['app://renderer'])
    expect(map.get('sandbox')).toEqual(['allow-scripts'])
    expect(csp).not.toContain('unsafe-')
  })

  it('allows the dev server as embedder', () => {
    const map = directives(buildPreviewCsp(new URL('http://localhost:5173/')))
    expect(map.get('frame-ancestors')).toEqual(['http://localhost:5173'])
  })
})
