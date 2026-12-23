// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  LAYOUT_ENTRIES,
  MENUS,
  resolveMenu,
  SEPARATOR,
  type MenuEntry,
} from '../../../src/renderer/workbench/commands/menus'
import { COMMANDS, findCommand, isHidden } from '../../../src/renderer/workbench/commands/registry'
import { useShellStore } from '../../../src/renderer/workbench/commands/shellStore'
import { BINDINGS, findBinding } from '../../../src/renderer/workbench/commands/useCommandShortcuts'
import { MAX_RESULTS, matchScore, rank } from '../../../src/renderer/workbench/palette/match'

function collectCommandIds(entries: readonly MenuEntry[]): string[] {
  const ids: string[] = []
  for (const entry of entries) {
    if (entry === SEPARATOR) continue
    if (typeof entry === 'string') {
      ids.push(entry)
    } else if ('command' in entry) {
      ids.push(entry.command)
    } else if ('entries' in entry) {
      ids.push(...collectCommandIds(entry.entries))
    }
  }
  return ids
}

describe('command registry and menus', () => {
  beforeEach(() => {
    useShellStore.setState({ appInfo: null, paletteQuery: null, dialog: null })
  })

  it('has unique command ids', () => {
    const ids = COMMANDS.map((command) => command.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('registers every command referenced by the menus and layout picker', () => {
    const referenced = [
      ...MENUS.flatMap((menu) => collectCommandIds(menu.entries)),
      ...collectCommandIds(LAYOUT_ENTRIES),
    ]
    for (const id of referenced) {
      expect(findCommand(id), `missing command ${id}`).toBeDefined()
    }
  })

  it('does not repeat keyboard shortcuts across commands or bindings', () => {
    const shortcuts = COMMANDS.flatMap((command) => (command.shortcut ? [command.shortcut] : []))
    expect(new Set(shortcuts).size).toBe(shortcuts.length)

    const bindingKeys = BINDINGS.map(
      (b) => `${b.ctrl ? 'C' : ''}${b.shift ? 'S' : ''}${b.alt ? 'A' : ''}:${b.code}`,
    )
    expect(new Set(bindingKeys).size).toBe(bindingKeys.length)
    for (const binding of BINDINGS) {
      expect(
        findCommand(binding.command),
        `missing binding command ${binding.command}`,
      ).toBeDefined()
    }
  })

  it('hides Developer Tools in packaged builds and resolves menus without leading separators', () => {
    useShellStore.setState({
      appInfo: {
        name: 'PlanetoIDE',
        version: '0.1.0',
        platform: 'win32',
        isPackaged: true,
        versions: { electron: '45', chrome: '130', node: '24' },
      },
    })
    expect(isHidden('tools.devTools')).toBe(true)
    const tools = MENUS.find((menu) => menu.label === 'Tools')
    expect(tools).toBeDefined()
    if (!tools) return
    const items = resolveMenu(tools.entries)
    expect(items.map((item) => item.key)).toEqual(['view.commandPalette', 'file.preferences'])
    expect(items[0]?.separated).toBe(false)

    useShellStore.setState({
      appInfo: {
        name: 'PlanetoIDE',
        version: '0.1.0',
        platform: 'win32',
        isPackaged: false,
        versions: { electron: '45', chrome: '130', node: '24' },
      },
    })
    expect(isHidden('tools.devTools')).toBe(false)
    expect(resolveMenu(tools.entries).map((item) => item.key)).toEqual([
      'tools.devTools',
      'view.commandPalette',
      'file.preferences',
    ])
  })

  it('matches shortcut strokes accurately', () => {
    expect(
      findBinding({ code: 'KeyP', ctrlKey: true, shiftKey: true, altKey: false, metaKey: false })
        ?.command,
    ).toBe('view.commandPalette')
    expect(
      findBinding({ code: 'KeyP', ctrlKey: true, shiftKey: false, altKey: false, metaKey: false })
        ?.command,
    ).toBe('go.file')
    expect(
      findBinding({ code: 'KeyP', ctrlKey: true, shiftKey: false, altKey: false, metaKey: true }),
    ).toBeUndefined()
  })
})

describe('palette matcher', () => {
  it('scores filename matches higher than directory matches and respects fuzzy order', () => {
    const fileMatch = matchScore('app', 'src/renderer/App.tsx')
    const dirMatch = matchScore('app', 'src/app/index.ts')
    expect(fileMatch).not.toBeNull()
    expect(dirMatch).not.toBeNull()
    if (fileMatch === null || dirMatch === null) return
    expect(fileMatch).toBeGreaterThan(dirMatch)
    expect(matchScore('zzz', 'src/renderer/App.tsx')).toBeNull()
  })

  it('caps ranked results at MAX_RESULTS', () => {
    const items = Array.from({ length: 150 }, (_, index) => `file-${index}.ts`)
    expect(rank(items, '', (item) => item)).toHaveLength(MAX_RESULTS)
    expect(rank(items, 'file', (item) => item)).toHaveLength(MAX_RESULTS)
  })
})
