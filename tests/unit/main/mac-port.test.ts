/** What PlanetoIDE does differently on macOS, as far as it can be checked on any system. */
import { describe, expect, it, vi } from 'vitest'
import { applyLoginPath, mergePaths, parseLoginPath } from '../../../src/main/core/login-path'
import { isSpotifyArtwork, parseSpotifyState } from '../../../src/main/music/macSpotify'
import { createPosixProfileDetector } from '../../../src/main/terminal/posix-profiles'

describe('the PATH of the login shell', () => {
  const mark = '__PLANETOIDE_PATH__'

  it('is found between the texts of the login files', () => {
    expect(parseLoginPath(`Welcome!\n${mark}/opt/bin:/usr/bin${mark}\nbye`)).toBe(
      '/opt/bin:/usr/bin',
    )
    expect(parseLoginPath('command not found')).toBeNull()
    expect(parseLoginPath(`${mark}${mark}`)).toBeNull()
  })

  it('keeps absolute entries once, in order', () => {
    expect(mergePaths('/a:/b:.', null, '/b::bin:/c')).toBe('/a:/b:/c')
  })

  it('completes the environment of an app started from Finder', async () => {
    const env: Record<string, string | undefined> = {
      HOME: '/Users/me',
      SHELL: '/bin/zsh',
      PATH: '/usr/bin:/bin',
    }
    const read = vi.fn(() => Promise.resolve('/Users/me/.nvm/bin:/usr/bin'))
    await applyLoginPath(env, 'darwin', read)
    expect(read).toHaveBeenCalledWith('/bin/zsh', '/Users/me')
    expect(env.PATH).toBe(
      '/Users/me/.nvm/bin:/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin:/Users/me/.local/bin',
    )
    expect(env.LANG).toBe('en_US.UTF-8')
  })

  it('survives a broken shell and does nothing on Windows', async () => {
    const env: Record<string, string | undefined> = { HOME: '/h', PATH: '/bin' }
    await applyLoginPath(env, 'darwin', () => Promise.reject(new Error('broken')))
    expect(env.PATH).toBe('/bin:/opt/homebrew/bin:/usr/local/bin:/h/.local/bin')
    const windows = { PATH: 'C:\\Windows' }
    await applyLoginPath(windows, 'win32')
    expect(windows).toEqual({ PATH: 'C:\\Windows' })
  })
})

describe('shells', () => {
  const detect = (files: readonly string[], shell?: string) =>
    createPosixProfileDetector({
      env: shell === undefined ? {} : { SHELL: shell },
      isFile: (file) => files.includes(file),
    })('/work')

  it('makes the login shell the default', async () => {
    const fish = '/opt/homebrew/bin/fish'
    const found = await detect(['/bin/zsh', '/bin/bash', fish], fish)
    expect(found.map(({ id, isDefault }) => [id, isDefault])).toEqual([
      ['zsh', false],
      ['bash', false],
      ['fish', true],
    ])
    expect(found[0]?.args).toEqual(['-l'])
  })

  it('never offers a shell from the open folder', async () => {
    const found = await detect(['/bin/zsh', '/work/zsh'], '/work/zsh')
    expect(found).toMatchObject([{ file: '/bin/zsh', isDefault: true }])
  })
})

describe('Spotify', () => {
  it('reads what plays', () => {
    const output = JSON.stringify({
      state: 'playing',
      title: 'Song',
      artist: 'Band',
      artwork: 'https://i.scdn.co/image/a',
      durationMs: 200_000,
      positionSec: 12.5,
    })
    expect(parseSpotifyState(output)).toEqual({
      running: true,
      playing: true,
      title: 'Song',
      artist: 'Band',
      source: 'spotify',
      artworkUrl: 'https://i.scdn.co/image/a',
      positionSec: 12.5,
      durationSec: 200,
    })
    expect(parseSpotifyState('{"state":"stopped"}')).toMatchObject({ running: true, title: null })
    expect(parseSpotifyState('')).toMatchObject({ running: false })
    expect(parseSpotifyState('{')).toMatchObject({ running: false })
  })

  it('loads covers only from Spotify', () => {
    expect(isSpotifyArtwork('https://i.scdn.co/image/a')).toBe(true)
    expect(isSpotifyArtwork('http://i.scdn.co/image/a')).toBe(false)
    expect(isSpotifyArtwork('https://scdn.co.example.com/a')).toBe(false)
    expect(isSpotifyArtwork('nonsense')).toBe(false)
  })
})
