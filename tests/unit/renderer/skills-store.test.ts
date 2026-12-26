// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { BUILTIN_SKILL_TEMPLATES, useSkillsStore } from '../../../src/renderer/state/skillsStore'

describe('skillsStore (Planeto Skills)', () => {
  beforeEach(() => {
    localStorage.clear()
    useSkillsStore.setState({ loaded: true, installed: [], errorMessage: null })
  })

  it('installs a template once and uninstalls it', () => {
    const store = useSkillsStore.getState()
    const tpl = BUILTIN_SKILL_TEMPLATES[0]
    expect(tpl).toBeDefined()
    if (!tpl) return

    store.installTemplate(tpl)
    expect(useSkillsStore.getState().installed).toHaveLength(1)

    const installed = useSkillsStore.getState().installed[0]
    if (!installed) return
    expect(store.installTemplate(tpl)).toBe(installed)
    expect(useSkillsStore.getState().installed).toHaveLength(1)

    store.uninstall(installed.id)
    expect(useSkillsStore.getState().installed).toHaveLength(0)
  })
})
