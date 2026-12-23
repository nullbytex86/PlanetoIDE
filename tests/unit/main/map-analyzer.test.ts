import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { analyzeProjectMap } from '../../../src/main/map/analyzer'

describe('Planeto Map AST analyzer', () => {
  it('extracts React components, JSX children, stores and config from a real folder', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'planeto-map-'))
    try {
      await mkdir(join(dir, 'src/components'), { recursive: true })
      await mkdir(join(dir, 'src/state'), { recursive: true })
      await writeFile(
        join(dir, 'src/components/TopBar.tsx'),
        [
          'import { Logo } from "./Logo"',
          'export function TopBar() {',
          '  return <header><Logo /></header>',
          '}',
        ].join('\n'),
        'utf8',
      )
      await writeFile(
        join(dir, 'src/state/appStore.ts'),
        'export const useAppStore = () => ({ count: 1 })\n',
        'utf8',
      )
      await writeFile(join(dir, 'package.json'), '{"name":"sample"}\n', 'utf8')

      const snapshot = await analyzeProjectMap(dir, 'ws-1')
      expect(snapshot.source).toBe('live')
      expect(snapshot.scannedFiles).toBe(3)

      const topBar = snapshot.nodes.find((n) => n.name === 'TopBar')
      expect(topBar).toBeDefined()
      expect(topBar?.category).toBe('Design')
      expect(topBar?.kind).toBe('component')
      expect(topBar?.children).toContain('Logo')
      expect(topBar?.startLine).toBe(2)

      const store = snapshot.nodes.find((n) => n.name === 'useAppStore')
      expect(store?.category).toBe('Logic')
      expect(store?.kind).toBe('store')

      const pkg = snapshot.nodes.find((n) => n.name === 'package.json')
      expect(pkg?.category).toBe('Configuration')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
