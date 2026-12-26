import type { OperationResult } from './types'

export const SKILL_CATEGORIES = [
  'Frontend',
  'Backend',
  'UI/UX',
  'Architecture',
  'Testing',
  'Security',
  'Refactoring',
  'Performance',
  'Documentation',
  'Game Development',
] as const

export type SkillCategory = (typeof SKILL_CATEGORIES)[number]

export interface InstalledSkill {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly category: SkillCategory
  readonly scope: 'global' | 'project'
  readonly enabled: boolean
  readonly favorite: boolean
  readonly instructions: string
  readonly source: 'template' | 'local' | 'imported' | 'registry'
  readonly sourceUrl?: string
  readonly sourceRepo?: string
  readonly hasScripts: boolean
  readonly installedAt: number
}

export interface RemoteSkill {
  readonly id: string
  readonly skillId: string
  readonly name: string
  readonly source: string
  readonly installs: number
  readonly isOfficial: boolean
  readonly url: string
}

export interface RemoteSkillPage {
  readonly items: readonly RemoteSkill[]
  readonly total: number
  readonly page: number
  readonly hasMore: boolean
}

export interface InstallRemoteSkillInput {
  readonly source: string
  readonly skillId: string
  readonly name?: string
}

/** The AI programs whose own skill folders the IDE manages. */
export const SKILL_AGENTS = ['claude', 'codex', 'gemini', 'opencode'] as const

export type SkillAgent = (typeof SKILL_AGENTS)[number]

export const SKILL_AGENT_LABELS: Readonly<Record<SkillAgent, string>> = {
  claude: 'Claude Code',
  codex: 'OpenAI Codex',
  gemini: 'Antigravity CLI (Gemini)',
  opencode: 'OpenCode',
}

/** The folder a skill gets in an AI's skill directory. */
export function skillFolderName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 64)
    .replace(/^-+|-+$/g, '')
  return slug || 'skill'
}

/** Points at one skill on disk without handing a path to the renderer. */
export interface AgentSkillRef {
  readonly agent: SkillAgent
  /** Index of the agent's skill directory the folder is in. */
  readonly root: number
  readonly folder: string
}

export interface AgentSkill extends AgentSkillRef {
  readonly name: string
  readonly description: string
  /** In `~/.agents/skills`, which several AI programs read. */
  readonly shared: boolean
}

export interface AgentSkillGroup {
  readonly agent: SkillAgent
  /** The AI program was found on this computer. */
  readonly detected: boolean
  readonly skills: readonly AgentSkill[]
}

export type SkillContent = Pick<InstalledSkill, 'name' | 'description' | 'instructions'>

export interface SkillDeployResult {
  readonly added: readonly SkillAgent[]
  /** Already had a skill in a folder of that name, which was left as it was. */
  readonly skipped: readonly SkillAgent[]
}

export const SKILLS_INVOKE = {
  agents: 'skills:agents',
  deploy: 'skills:deploy',
  copy: 'skills:copy',
  removeFromAgent: 'skills:remove-from-agent',
  list: 'skills:list',
  saveAll: 'skills:save-all',
  importFile: 'skills:import-file',
  browse: 'skills:browse',
  search: 'skills:search',
  installRemote: 'skills:install-remote',
  openUrl: 'skills:open-url',
} as const

export const SKILLS_INVOKE_ALLOWLIST = [
  SKILLS_INVOKE.list,
  SKILLS_INVOKE.saveAll,
  SKILLS_INVOKE.importFile,
  SKILLS_INVOKE.browse,
  SKILLS_INVOKE.search,
  SKILLS_INVOKE.installRemote,
  SKILLS_INVOKE.openUrl,
  SKILLS_INVOKE.agents,
  SKILLS_INVOKE.deploy,
  SKILLS_INVOKE.copy,
  SKILLS_INVOKE.removeFromAgent,
] as const

export interface SkillsInvokeMap {
  [SKILLS_INVOKE.agents]: { args: []; result: OperationResult<readonly AgentSkillGroup[]> }
  [SKILLS_INVOKE.deploy]: {
    args: [skill: SkillContent, agents: readonly SkillAgent[]]
    result: OperationResult<SkillDeployResult>
  }
  [SKILLS_INVOKE.copy]: {
    args: [from: AgentSkillRef, agents: readonly SkillAgent[]]
    result: OperationResult<SkillDeployResult>
  }
  [SKILLS_INVOKE.removeFromAgent]: { args: [skill: AgentSkillRef]; result: OperationResult }
  [SKILLS_INVOKE.list]: { args: []; result: OperationResult<readonly InstalledSkill[]> }
  [SKILLS_INVOKE.saveAll]: {
    args: [skills: readonly InstalledSkill[]]
    result: OperationResult
  }
  [SKILLS_INVOKE.importFile]: { args: []; result: OperationResult<InstalledSkill> }
  [SKILLS_INVOKE.browse]: { args: [page?: number]; result: OperationResult<RemoteSkillPage> }
  [SKILLS_INVOKE.search]: { args: [query: string]; result: OperationResult<RemoteSkillPage> }
  [SKILLS_INVOKE.installRemote]: {
    args: [input: InstallRemoteSkillInput]
    result: OperationResult<InstalledSkill>
  }
  [SKILLS_INVOKE.openUrl]: { args: [url: string]; result: OperationResult }
}

export interface PlanetoSkillsApi {
  agents(): Promise<OperationResult<readonly AgentSkillGroup[]>>
  deploy(
    skill: SkillContent,
    agents: readonly SkillAgent[],
  ): Promise<OperationResult<SkillDeployResult>>
  copy(
    from: AgentSkillRef,
    agents: readonly SkillAgent[],
  ): Promise<OperationResult<SkillDeployResult>>
  removeFromAgent(skill: AgentSkillRef): Promise<OperationResult>
  list(): Promise<OperationResult<readonly InstalledSkill[]>>
  saveAll(skills: readonly InstalledSkill[]): Promise<OperationResult>
  importFile(): Promise<OperationResult<InstalledSkill>>
  browse(page?: number): Promise<OperationResult<RemoteSkillPage>>
  search(query: string): Promise<OperationResult<RemoteSkillPage>>
  installRemote(input: InstallRemoteSkillInput): Promise<OperationResult<InstalledSkill>>
  openUrl(url: string): Promise<OperationResult>
}
