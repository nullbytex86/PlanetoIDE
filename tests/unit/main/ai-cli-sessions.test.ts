import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const spawnPty = vi.hoisted(() => vi.fn())
vi.mock('../../../src/main/terminal/pty', () => ({ loadSpawnPty: () => spawnPty }))

import { AiCliSessionManager } from '../../../src/main/ai/cliSessions'

function commandLine(mode: 'run' | 'install'): string {
  const manager = new AiCliSessionManager({
    emitData: () => undefined,
    emitExit: () => undefined,
    getCwd: () => process.cwd(),
  })
  expect(manager.start('gemini', 80, 24, mode)?.label).toBe('Antigravity CLI (Gemini)')
  const args = spawnPty.mock.calls[0]?.[1] as string[]
  return args.at(-1) ?? ''
}

describe('Gemini CLI window', () => {
  beforeEach(() => {
    spawnPty.mockReset()
    spawnPty.mockReturnValue({ onData: vi.fn(), onExit: vi.fn(), write: vi.fn(), kill: vi.fn() })
  })

  it('runs Antigravity CLI, also from its install folder missing in PATH', () => {
    const line = commandLine('run')
    expect(line).toMatch(/ agy$/)
    expect(line).toContain(process.platform === 'win32' ? '\\agy\\bin' : '.local/bin')
  })

  it('installs Antigravity CLI and then starts it', () => {
    const line = commandLine('install')
    expect(line).toContain('https://antigravity.google/cli/install.')
    expect(line).not.toContain('LASTEXITCODE')
    expect(line).toContain(' agy')
  })

  it('saves pasted clipboard images to a session temp folder and cleans them up on close', async () => {
    const manager = new AiCliSessionManager({
      emitData: () => undefined,
      emitExit: () => undefined,
      getCwd: () => process.cwd(),
    })
    const session = manager.start('gemini', 80, 24, 'run')
    expect(session).not.toBeNull()
    if (!session) return
    const { sessionId } = session

    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    const dataUrl = `data:image/png;base64,${pngBytes.toString('base64')}`

    const savedPath = await manager.saveImage(sessionId, dataUrl)
    expect(savedPath).not.toBeNull()
    if (!savedPath) return
    expect(savedPath).toMatch(/paste-1\.png$/)
    expect(await readFile(savedPath)).toEqual(pngBytes)

    // Rejects unknown sessions and unsupported payloads.
    expect(await manager.saveImage('missing', dataUrl)).toBeNull()
    expect(await manager.saveImage(sessionId, 'data:text/plain;base64,SGVsbG8=')).toBeNull()

    const folder = dirname(savedPath)
    expect(existsSync(folder)).toBe(true)
    manager.close(sessionId)
    expect(existsSync(folder)).toBe(false)
  })
})
