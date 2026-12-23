// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { useAiStore } from '../../../src/renderer/state/aiStore'
import { BUILTIN_SKILL_TEMPLATES, useSkillsStore } from '../../../src/renderer/state/skillsStore'

describe('skillsStore (Planeto Skills)', () => {
  beforeEach(() => {
    localStorage.clear()
    useSkillsStore.setState({ loaded: true, installed: [], errorMessage: null })
    useAiStore.getState().clearChips()
  })

  it('installs templates, toggles enablement, attaches to AI, and uninstalls', () => {
    const store = useSkillsStore.getState()
    const tpl = BUILTIN_SKILL_TEMPLATES[0]
    expect(tpl).toBeDefined()
    if (!tpl) return

    store.installTemplate(tpl)
    expect(useSkillsStore.getState().installed).toHaveLength(1)

    const installed = useSkillsStore.getState().installed[0]
    if (!installed) return
    store.attachToAi(installed)
    expect(useAiStore.getState().attachedChips.some((c) => c.id === `skill:${installed.id}`)).toBe(
      true,
    )

    store.toggleEnabled(installed.id)
    expect(useSkillsStore.getState().installed[0]?.enabled).toBe(false)

    store.uninstall(installed.id)
    expect(useSkillsStore.getState().installed).toHaveLength(0)
  })
})
