import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ToolWorkspace } from '../../../src/main/core/tool-domain'
import { createPreview, type PreviewPorts } from '../../../src/main/preview'
import { PREVIEW_ORIGIN } from '../../../src/shared/preview-protocol'

let root: string
let open: ToolWorkspace | null
const confirm = vi.fn<PreviewPorts['confirm']>()
const openPath = vi.fn<PreviewPorts['openPath']>()

const preview = () =>
  createPreview({
    getWorkspace: (id) => (open?.id === id ? open : null),
    confirm,
    openPath,
    isPolish: () => false,
  })
const url = (path: string) => `${PREVIEW_ORIGIN}/${path}`

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'planeto-preview-')))
  for (const directory of ['docs', '.git', 'data']) await mkdir(join(root, directory))
  for (const file of ['index.html', 'docs/index.html', '.env', '.git/config', 'data/keys.json']) {
    await writeFile(join(root, file), file)
  }
  // Only what the preview reads of a workspace.
  open = { id: 'w1', guard: { root, protectedDirectory: join(root, 'data') } } as ToolWorkspace
  confirm.mockReset().mockResolvedValue(1)
  openPath.mockReset().mockResolvedValue('')
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('createPreview', () => {
  it('serves nothing before the user agrees', async () => {
    const subject = preview()
    expect(await subject.file(url('index.html'))).toBeNull()
    confirm.mockResolvedValue(0)
    const result = await subject.start('w1', 'index.html')
    expect(result.ok ? null : result.error.code).toBe('CANCELLED')
    expect(await subject.file(url('index.html'))).toBeNull()
  })

  it('asks once per opened folder and revokes when it closes', async () => {
    const subject = preview()
    await subject.start('w1', 'index.html')
    await subject.start('w1', 'docs/index.html')
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(await subject.file(url('docs/?v=2'))).not.toBeNull()
    open = null
    expect(await subject.file(url('index.html'))).toBeNull()
  })

  it.each(['.env', '.git/config', 'data/keys.json', '../x', '%2e%2e/x', 'missing.js'])(
    'does not serve %s',
    async (path) => {
      const subject = preview()
      await subject.start('w1', 'index.html')
      expect(await subject.file(url(path))).toBeNull()
    },
  )

  it('does not follow a link to a hidden folder', async () => {
    await symlink(join(root, '.git'), join(root, 'plain'), 'junction')
    const subject = preview()
    await subject.start('w1', 'index.html')
    expect(await subject.file(url('plain/config'))).toBeNull()
  })

  it('opens only HTML pages of the open folder externally', async () => {
    const subject = preview()
    expect((await subject.openExternal('w1', '.env')).ok).toBe(false)
    expect((await subject.openExternal('other', 'index.html')).ok).toBe(false)
    expect(openPath).not.toHaveBeenCalled()
    expect((await subject.openExternal('w1', 'index.html')).ok).toBe(true)
    expect(openPath).toHaveBeenCalledWith(join(root, 'index.html'))
  })
})
