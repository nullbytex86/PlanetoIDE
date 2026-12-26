import {
  SKILL_AGENT_LABELS,
  type AgentSkillGroup,
  type AgentSkillRef,
  type InstalledSkill,
  type RemoteSkill,
  type SkillAgent,
  type SkillCategory,
  type SkillContent,
  type SkillDeployResult,
} from '@shared/skills'
import type { OperationResult } from '@shared/types'
import { create } from 'zustand'
import { planeto } from '../services/planeto'
import { parseJson, readStorage, writeStorage } from '../services/storage'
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
  readonly remoteSkills: readonly RemoteSkill[]
  readonly remoteTotal: number
  readonly remotePage: number
  readonly remoteHasMore: boolean
  readonly remoteLoading: boolean
  readonly remoteError: string | null
  readonly remoteQuery: string
  readonly installingIds: readonly string[]
  /** Skills each AI program has on disk; `null` until read. */
  readonly agents: readonly AgentSkillGroup[] | null
  /** What the last change to an AI's skills did. */
  readonly notice: string | null

  loadAgents(): Promise<void>
  addToAgents(skill: SkillContent, agents: readonly SkillAgent[]): Promise<void>
  copyToAgents(from: AgentSkillRef, agents: readonly SkillAgent[]): Promise<void>
  removeFromAgent(skill: AgentSkillRef): Promise<void>
  load(): Promise<void>
  loadRemoteCatalog(reset?: boolean): Promise<void>
  searchRemoteCatalog(query: string): Promise<void>
  installRemoteSkill(remote: RemoteSkill): Promise<InstalledSkill | null>
  openSkillUrl(url: string): Promise<void>
  installTemplate(template: SkillTemplate, scope?: 'global' | 'project'): InstalledSkill
  createLocalSkill(input: {
    name: string
    description: string
    category: SkillCategory
    instructions: string
    scope?: 'global' | 'project'
  }): InstalledSkill
  importFromFile(): Promise<InstalledSkill | null>
  toggleFavorite(id: string): void
  uninstall(id: string): void
}

export const useSkillsStore = create<SkillsState>()((set, get) => {
  const save = () => void persistSkills(get().installed)
  let remoteRequestId = 0

  const report = async (result: OperationResult<SkillDeployResult>) => {
    if (!result.ok) {
      set({ errorMessage: result.error.message })
      return
    }
    const names = (ids: readonly SkillAgent[]) => ids.map((id) => SKILL_AGENT_LABELS[id]).join(', ')
    const { added, skipped } = result.value
    set({
      errorMessage: null,
      notice: [
        added.length > 0 ? tr('Added to: {0}', names(added)) : '',
        skipped.length > 0 ? tr('Already there: {0}', names(skipped)) : '',
      ]
        .filter(Boolean)
        .join(' · '),
    })
    await get().loadAgents()
  }

  return {
    loaded: false,
    installed: [],
    errorMessage: null,
    remoteSkills: [],
    remoteTotal: 0,
    remotePage: 0,
    remoteHasMore: false,
    remoteLoading: false,
    remoteError: null,
    remoteQuery: '',
    installingIds: [],
    agents: null,
    notice: null,

    loadAgents: async () => {
      const res = await planeto.skills?.agents()
      if (res?.ok) set({ agents: res.value })
      else if (res) set({ errorMessage: res.error.message })
    },

    addToAgents: async (skill, agents) => {
      if (!planeto.skills) return
      const { name, description, instructions } = skill
      await report(await planeto.skills.deploy({ name, description, instructions }, agents))
    },

    copyToAgents: async ({ agent, root, folder }, agents) => {
      if (!planeto.skills) return
      await report(await planeto.skills.copy({ agent, root, folder }, agents))
    },

    removeFromAgent: async ({ agent, root, folder }) => {
      const res = await planeto.skills?.removeFromAgent({ agent, root, folder })
      if (!res) return
      set({ notice: null, errorMessage: res.ok ? null : res.error.message })
      await get().loadAgents()
    },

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

    loadRemoteCatalog: async (reset = true) => {
      if (!planeto.skills?.browse) {
        set({
          remoteLoading: false,
          remoteError: tr('Browsing skills.sh requires the desktop app.'),
        })
        return
      }
      const reqId = ++remoteRequestId
      const nextPage = reset ? 0 : get().remotePage + 1
      set({ remoteLoading: true, remoteError: null, ...(reset ? { remoteQuery: '' } : {}) })
      const res = await planeto.skills.browse(nextPage)
      if (reqId !== remoteRequestId) return
      if (!res.ok) {
        set({ remoteLoading: false, remoteError: res.error.message })
        return
      }
      const incoming = res.value.items
      set((state) => {
        if (reset) {
          return {
            remoteSkills: incoming,
            remoteTotal: res.value.total,
            remotePage: res.value.page,
            remoteHasMore: res.value.hasMore,
            remoteLoading: false,
            remoteError: null,
          }
        }
        const existing = new Set(state.remoteSkills.map((s) => s.id))
        const merged = [...state.remoteSkills, ...incoming.filter((s) => !existing.has(s.id))]
        return {
          remoteSkills: merged,
          remoteTotal: res.value.total,
          remotePage: res.value.page,
          remoteHasMore: res.value.hasMore,
          remoteLoading: false,
          remoteError: null,
        }
      })
    },

    searchRemoteCatalog: async (query) => {
      const trimmed = query.trim()
      if (trimmed.length < 2) {
        await get().loadRemoteCatalog(true)
        return
      }
      if (!planeto.skills?.search) {
        set({
          remoteLoading: false,
          remoteError: tr('Browsing skills.sh requires the desktop app.'),
        })
        return
      }
      const reqId = ++remoteRequestId
      set({ remoteLoading: true, remoteError: null, remoteQuery: trimmed })
      const res = await planeto.skills.search(trimmed)
      if (reqId !== remoteRequestId) return
      if (!res.ok) {
        set({ remoteLoading: false, remoteError: res.error.message })
        return
      }
      set({
        remoteSkills: res.value.items,
        remoteTotal: res.value.total,
        remotePage: 0,
        remoteHasMore: false,
        remoteLoading: false,
        remoteError: null,
      })
    },

    installRemoteSkill: async (remote) => {
      const existing = get().installed.find((s) => s.id === remote.id)
      if (existing) return existing
      if (get().installingIds.includes(remote.id)) return null
      if (!planeto.skills?.installRemote) {
        set({ errorMessage: tr('Installing skills from skills.sh requires the desktop app.') })
        return null
      }
      set((state) => ({
        errorMessage: null,
        installingIds: [...state.installingIds, remote.id],
      }))
      const res = await planeto.skills.installRemote({
        source: remote.source,
        skillId: remote.skillId,
        name: remote.name,
      })
      set((state) => ({
        installingIds: state.installingIds.filter((id) => id !== remote.id),
      }))
      if (res.ok) {
        set((state) => {
          if (state.installed.some((s) => s.id === res.value.id)) return state
          return { installed: [res.value, ...state.installed] }
        })
        save()
        return res.value
      }
      set({ errorMessage: res.error.message })
      return null
    },

    openSkillUrl: async (url) => {
      if (planeto.skills?.openUrl) {
        await planeto.skills.openUrl(url)
      }
    },

    installTemplate: (template, scope = 'global') => {
      const existing = get().installed.find((s) => s.id === template.id)
      if (existing) return existing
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
      return skill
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
        return null
      }
      set({ errorMessage: null })
      const res = await planeto.skills.importFile()
      if (res.ok) {
        set(({ installed }) => ({ installed: [res.value, ...installed] }))
        save()
        return res.value
      }
      if (res.error.code !== 'CANCELLED') set({ errorMessage: res.error.message })
      return null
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
  }
})
