import { describe, expect, it, vi } from 'vitest'
import { APP_ORIGIN } from '../../../src/main/core/origins'
import { windowSizes } from '../../../src/main/core/window-bounds'

// Unit tests are type-checked without Node types (tsconfig.web.json), so the modules that use
// `node:path` are loaded by name and typed here.
const { join, resolve } = await vi.importActual<{
  join(...paths: string[]): string
  resolve(...paths: string[]): string
}>('node:path')
const { contentTypeFor } = await vi.importActual<{
  contentTypeFor(filePath: string): string
}>('../../../src/main/core/mime')
const { resolveRequestPath } = await vi.importActual<{
  resolveRequestPath(requestUrl: string, origin: string, rootDir: string): string | null
}>('../../../src/main/core/paths')

const ROOT = resolve('served-root')
const request = (path: string) => resolveRequestPath(`${APP_ORIGIN}${path}`, APP_ORIGIN, ROOT)

describe('resolveRequestPath', () => {
  it('maps paths inside the root', () => {
    expect(request('/')).toBe(join(ROOT, 'index.html'))
    expect(request('/assets/a%20b.js?x=1#y')).toBe(join(ROOT, 'assets', 'a b.js'))
  })

  it.each([
    '/..%2fsecret.txt',
    '/..%5csecret.txt',
    '/assets/..%2f..%2fsecret.txt',
    '/C:/Windows/win.ini',
    '/C%3A%5CWindows',
    '/file.txt:stream',
    '/file.txt.',
    '/file.txt%20',
    '/%00',
    '/a%0ab',
    '/%E0%A4%A',
  ])('rejects %s', (path) => {
    expect(request(path)).toBeNull()
  })

  it.each(['/../secret.txt', '/%2e%2e/secret.txt', '/a/../../../secret.txt'])(
    'keeps normalised dot segments inside the root: %s',
    (path) => {
      expect(request(path)).toBe(join(ROOT, 'secret.txt'))
    },
  )

  it('rejects other origins and malformed URLs', () => {
    expect(resolveRequestPath('app://other/index.html', APP_ORIGIN, ROOT)).toBeNull()
    expect(resolveRequestPath('https://renderer/index.html', APP_ORIGIN, ROOT)).toBeNull()
    expect(resolveRequestPath('garbage', APP_ORIGIN, ROOT)).toBeNull()
  })
})

describe('contentTypeFor', () => {
  it('knows the served types, ignoring case', () => {
    expect(contentTypeFor('a.html')).toBe('text/html; charset=utf-8')
    expect(contentTypeFor('a.MJS')).toBe('text/javascript; charset=utf-8')
    expect(contentTypeFor('a.woff2')).toBe('font/woff2')
    expect(contentTypeFor('a.wasm')).toBe('application/wasm')
  })

  it('falls back to a binary type', () => {
    expect(contentTypeFor('a.exe')).toBe('application/octet-stream')
    expect(contentTypeFor('noextension')).toBe('application/octet-stream')
  })
})

describe('windowSizes', () => {
  it('uses the defaults on a large display', () => {
    expect(windowSizes({ width: 2560, height: 1400 })).toEqual({
      initial: { width: 1600, height: 960 },
      minimum: { width: 960, height: 600 },
    })
  })

  it('never exceeds the work area', () => {
    expect(windowSizes({ width: 910, height: 512 })).toEqual({
      initial: { width: 910, height: 512 },
      minimum: { width: 910, height: 512 },
    })
  })
})
