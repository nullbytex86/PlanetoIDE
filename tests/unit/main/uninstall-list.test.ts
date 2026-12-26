import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const { removalScript, default: afterPack } = createRequire(import.meta.url)(
  '../../../build/after-pack.cjs',
) as {
  removalScript: (root: string) => string
  default: (context: { electronPlatformName: string; appOutDir: string }) => Promise<void>
}

let root = ''
afterEach(() => rm(root, { recursive: true, force: true }))

describe('the list of files the uninstaller removes', () => {
  it('names every packaged file and removes folders only when empty, deepest first', async () => {
    root = await mkdtemp(join(tmpdir(), 'planeto-pack-'))
    await mkdir(join(root, 'resources', 'deep'), { recursive: true })
    await writeFile(join(root, 'App.exe'), '')
    await writeFile(join(root, 'resources', 'deep', 'a$b.js'), '')

    const lines = removalScript(root)
      .split('\r\n')
      .map((line) => line.trim())

    expect(lines).toContain('Delete "$INSTDIR\\App.exe"')
    expect(lines).toContain('Delete "$INSTDIR\\resources\\deep\\a$$b.js"')
    expect(lines.filter((line) => line.startsWith('RMDir'))).toEqual([
      'RMDir "$INSTDIR\\resources\\deep"',
      'RMDir "$INSTDIR\\resources"',
      'RMDir "$INSTDIR"',
    ])
    expect(removalScript(root)).not.toContain('/r')
  })

  it('is written only for Windows', async () => {
    // Listing a folder that does not exist would throw.
    const appOutDir = join(tmpdir(), 'planeto-pack-missing')
    await expect(afterPack({ electronPlatformName: 'darwin', appOutDir })).resolves.toBeUndefined()
  })
})
