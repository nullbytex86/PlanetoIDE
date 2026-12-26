import { describe, expect, it } from 'vitest'
import { isAllowedNavigation } from '../../../src/main/core/navigation'
import {
  APP_ENTRY_URL,
  APP_ORIGIN,
  originOf,
  PREVIEW_ORIGIN,
  resolveDevServerUrl,
} from '../../../src/main/core/origins'

describe('originOf', () => {
  it('returns scheme and host for custom and web schemes', () => {
    expect(originOf(APP_ENTRY_URL)).toBe(APP_ORIGIN)
    expect(originOf('http://localhost:5173/a?b=1#c')).toBe('http://localhost:5173')
    expect(originOf(`${PREVIEW_ORIGIN}/index.html`)).toBe(PREVIEW_ORIGIN)
  })

  it.each([
    '',
    'not a url',
    'file:///C:/x.html',
    'data:text/html,hi',
    'about:blank',
    'javascript:alert(1)',
    'http://user@localhost/',
    'http://:pw@localhost/',
  ])('returns null for %j', (url) => {
    expect(originOf(url)).toBeNull()
  })
})

describe('resolveDevServerUrl', () => {
  it.each(['http://localhost:5173', 'http://127.0.0.1:5173/', 'https://[::1]:5173/'])(
    'accepts loopback %s when unpackaged',
    (value) => {
      expect(resolveDevServerUrl(value, false)?.href).toBe(new URL(value).href)
    },
  )

  it.each([
    undefined,
    '',
    'nonsense',
    'http://example.com:5173',
    'http://localhost.evil.com',
    'http://127.0.0.1.evil.com',
    'http://localhost@evil.com',
    'ftp://localhost/',
    'app://localhost/',
    'file:///C:/index.html',
  ])('rejects %j', (value) => {
    expect(resolveDevServerUrl(value, false)).toBeNull()
  })

  it('ignores the dev server in a packaged app', () => {
    expect(resolveDevServerUrl('http://localhost:5173', true)).toBeNull()
  })
})

describe('isAllowedNavigation', () => {
  it('keeps the main frame on the renderer origin', () => {
    expect(isAllowedNavigation(APP_ENTRY_URL, true, APP_ORIGIN)).toBe(true)
    expect(isAllowedNavigation(`${PREVIEW_ORIGIN}/index.html`, true, APP_ORIGIN)).toBe(false)
    expect(isAllowedNavigation('https://example.com/', true, APP_ORIGIN)).toBe(false)
    expect(isAllowedNavigation('file:///C:/x.html', true, APP_ORIGIN)).toBe(false)
  })

  it('lets subframes show only the preview', () => {
    expect(isAllowedNavigation(`${PREVIEW_ORIGIN}/index.html`, false, APP_ORIGIN)).toBe(true)
    expect(isAllowedNavigation(APP_ENTRY_URL, false, APP_ORIGIN)).toBe(false)
    expect(isAllowedNavigation('planeto-preview://other/index.html', false, APP_ORIGIN)).toBe(false)
    expect(isAllowedNavigation('https://example.com/', false, APP_ORIGIN)).toBe(false)
  })

  it('lets subframes show the phone preview, but no other local server', () => {
    expect(isAllowedNavigation('http://localhost:19006/', false, APP_ORIGIN)).toBe(true)
    expect(isAllowedNavigation('http://localhost:19006/', true, APP_ORIGIN)).toBe(false)
    expect(isAllowedNavigation('http://localhost:8081/', false, APP_ORIGIN)).toBe(false)
  })
})
