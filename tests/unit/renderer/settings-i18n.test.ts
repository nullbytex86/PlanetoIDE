// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { translate } from '../../../src/renderer/i18n'
import { parseSettings, useSettingsStore } from '../../../src/renderer/state/settingsStore'

describe('settings and i18n', () => {
  it('migrates version 1 settings cleanly to version 2 defaults', () => {
    const parsed = parseSettings(
      JSON.stringify({
        version: 1,
        appearance: { theme: 'planeto-dark', reducedMotion: 'on' },
        editor: { fontSize: 16, tabSize: 4, wordWrap: true, minimap: false },
      }),
    )
    expect(parsed.general.language).toBe('en')
    expect(parsed.appearance.reducedMotion).toBe('on')
    expect(parsed.editor.fontSize).toBe(16)
    expect(parsed.editor.tabSize).toBe(4)
    expect(parsed.editor.wordWrap).toBe(true)
    expect(parsed.editor.minimap).toBe(false)
    expect(parsed.editor.lineNumbers).toBe(true)
  })

  it('switches language between English and Polish immediately', () => {
    expect(translate('en', 'menu.File')).toBe('File')
    expect(translate('pl', 'menu.File')).toBe('Plik')
    expect(translate('pl', 'settings.title')).toBe('Ustawienia i preferencje')

    useSettingsStore.getState().setLanguage('pl')
    expect(useSettingsStore.getState().settings.general.language).toBe('pl')
    expect(document.documentElement.lang).toBe('pl')

    useSettingsStore.getState().resetSettings()
    expect(useSettingsStore.getState().settings.general.language).toBe('en')
  })
})
