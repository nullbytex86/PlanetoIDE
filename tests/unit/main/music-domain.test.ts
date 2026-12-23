import { describe, expect, it } from 'vitest'
import { isPlatformArg, PLATFORM_URLS } from '../../../src/main/music'

describe('Planeto Music platform allowlist', () => {
  it('accepts only known HTTPS streaming platforms', () => {
    expect(isPlatformArg(['spotify'])).toBe(true)
    expect(isPlatformArg(['larpify'])).toBe(true)
    expect(isPlatformArg(['youtube-music'])).toBe(true)
    expect(isPlatformArg(['apple-music'])).toBe(true)
    expect(isPlatformArg(['soundcloud'])).toBe(true)
    expect(isPlatformArg(['https://evil.example'])).toBe(false)
    expect(isPlatformArg([])).toBe(false)
    for (const url of Object.values(PLATFORM_URLS)) {
      expect(url.startsWith('https://')).toBe(true)
    }
  })
})
