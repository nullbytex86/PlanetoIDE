import type { InstalledSkill, SkillCategory } from '@shared/skills'
import { create } from 'zustand'
import { planeto } from '../services/planeto'
import { parseJson, readStorage, writeStorage } from '../services/storage'
import { useAiStore } from './aiStore'
import { tr } from '../i18n/tr'

const STORAGE_KEY = 'planeto.skills'

export interface SkillTemplate {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly category: SkillCategory
  readonly instructions: string
}

/** Local built-in instruction templates. No fake ratings or download counts. */
export const BUILTIN_SKILL_TEMPLATES: readonly SkillTemplate[] = [
  {
    id: 'tpl-react-perf',
    name: 'React Performance',
    description: 'Audit re-renders, memoization, bundle size and state selectors in React apps.',
    category: 'Performance',
    instructions:
      'Focus on minimizing unnecessary React re-renders, avoiding inline object allocations in hot paths, and keeping Zustand selectors atomic.',
  },
  {
    id: 'tpl-ui-design',
    name: 'UI Design Expert',
    description: tr('Design system consistency, contrast (WCAG AA), spacing, typography and a11y.'),
    category: 'UI/UX',
    instructions:
      'Use design tokens exclusively, enforce >=4.5:1 text contrast, keyboard navigability, visible focus rings and clean visual hierarchy.',
  },
  {
    id: 'tpl-electron-sec',
    name: 'Electron Development',
    description: tr(
      'Hardened Electron IPC, contextIsolation, sandbox, preload boundaries and CSP.',
    ),
    category: 'Security',
    instructions:
      'Keep contextIsolation, sandbox and webSecurity enabled. Validate IPC senders and arguments in main. Never expose secrets to renderer.',
  },
  {
    id: 'tpl-clean-arch',
    name: 'Clean Architecture',
    description: tr(
      'Clear module boundaries, dependency inversion and small composable functions.',
    ),
    category: 'Architecture',
    instructions:
      'Keep domain logic pure and testable, avoid circular imports across feature folders, and prefer explicit contracts.',
  },
  {
    id: 'tpl-code-review',
    name: 'Code Review',
    description: 'Thorough bug, edge-case, security and maintainability review checklist.',
    category: 'Refactoring',
    instructions:
      'Prioritize correctness, race conditions, security boundaries, error handling and clear naming over stylistic nitpicks.',
  },
  {
    id: 'tpl-test-gen',
    name: 'Test Generator',
    description: tr('Write focused Vitest unit tests and Playwright E2E regression tests.'),
    category: 'Testing',
    instructions:
      'Write deterministic, isolated tests asserting real behavior rather than implementation internals.',
  },
  {
    id: 'tpl-tailwind',
    name: 'Tailwind Design',
    description: tr('Clean Tailwind CSS v4 layouts wired to CSS custom property tokens.'),
    category: 'Frontend',
    instructions:
      'Use Tailwind utilities backed by CSS variables for colors, radii and spacing. Avoid hardcoded hex values in components.',
  },
  {
    id: 'tpl-docs',
    name: 'Documentation Writer',
    description: tr('Concise technical docs, architecture notes and clear API references.'),
    category: 'Documentation',
    instructions:
      'Write concise, accurate documentation grounded directly in the code without fluff or speculation.',
  },
]

async function persistSkills(skills: readonly InstalledSkill[]): Promise<void> {
  if (planeto.skills) {
    await planeto.skills.saveAll(skills)
  } else {
    writeStorage(STORAGE_KEY, JSON.stringify(skills))
  }
}

interface SkillsState {
  readonly loaded: boolean
  readonly installed: readonly InstalledSkill[]
  readonly errorMessage: string | null

  load(): Promise<void>
  installTemplate(template: SkillTemplate, scope?: 'global' | 'project'): void
  createLocalSkill(input: {
    name: string
    description: string
    category: SkillCategory
    instructions: string
    scope?: 'global' | 'project'
  }): InstalledSkill
  importFromFile(): Promise<void>
  toggleEnabled(id: string): void
  toggleFavorite(id: string): void
  uninstall(id: string): void
  attachToAi(skill: InstalledSkill): void
}

export const useSkillsStore = create<SkillsState>()((set, get) => {
  const save = () => void persistSkills(get().installed)

  return {
    loaded: false,
    installed: [],
    errorMessage: null,

    load: async () => {
      if (get().loaded) return
      if (planeto.skills) {
        const res = await planeto.skills.list()
        if (res.ok) {
          set({ loaded: true, installed: res.value })
          return
        }
      }
      const parsed = parseJson(readStorage(STORAGE_KEY))
      set({ loaded: true, installed: Array.isArray(parsed) ? (parsed as InstalledSkill[]) : [] })
    },

    installTemplate: (template, scope = 'global') => {
      if (get().installed.some((s) => s.id === template.id)) return
      const skill: InstalledSkill = {
        id: template.id,
        name: template.name,
        description: template.description,
        category: template.category,
        scope,
        enabled: true,
        favorite: false,
        instructions: template.instructions,
        source: 'template',
        hasScripts: false,
        installedAt: Date.now(),
      }
      set(({ installed }) => ({ installed: [skill, ...installed] }))
      save()
    },

    createLocalSkill: (input) => {
      const skill: InstalledSkill = {
        id: `local-${Date.now().toString(36)}`,
        name: input.name.trim() || 'Custom Skill',
        description: input.description.trim() || tr('Custom local skill.'),
        category: input.category,
        scope: input.scope ?? 'global',
        enabled: true,
        favorite: false,
        instructions: input.instructions.trim(),
        source: 'local',
        hasScripts: false,
        installedAt: Date.now(),
      }
      set(({ installed }) => ({ installed: [skill, ...installed] }))
      save()
      return skill
    },

    importFromFile: async () => {
      if (!planeto.skills) {
        set({ errorMessage: tr('Importing local SKILL.md files requires the desktop app.') })
        return
      }
      set({ errorMessage: null })
      const res = await planeto.skills.importFile()
      if (res.ok) {
        set(({ installed }) => ({ installed: [res.value, ...installed] }))
        save()
      } else if (res.error.code !== 'CANCELLED') {
        set({ errorMessage: res.error.message })
      }
    },

    toggleEnabled: (id) => {
      set(({ installed }) => ({
        installed: installed.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)),
      }))
      save()
    },

    toggleFavorite: (id) => {
      set(({ installed }) => ({
        installed: installed.map((s) => (s.id === id ? { ...s, favorite: !s.favorite } : s)),
      }))
      save()
    },

    uninstall: (id) => {
      set(({ installed }) => ({ installed: installed.filter((s) => s.id !== id) }))
      save()
    },

    attachToAi: (skill) => {
      useAiStore.getState().attachChip(
        {
          id: `skill:${skill.id}`,
          kind: 'skill',
          label: tr('Skill: {0}', skill.name),
          detail: skill.category,
          instructions: skill.instructions,
        },
        true,
      )
    },
  }
})
