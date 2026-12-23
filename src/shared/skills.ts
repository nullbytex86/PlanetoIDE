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
  readonly source: 'template' | 'local' | 'imported'
  readonly hasScripts: boolean
  readonly installedAt: number
}

export const SKILLS_INVOKE = {
  list: 'skills:list',
  saveAll: 'skills:save-all',
  importFile: 'skills:import-file',
} as const

export const SKILLS_INVOKE_ALLOWLIST = [
  SKILLS_INVOKE.list,
  SKILLS_INVOKE.saveAll,
  SKILLS_INVOKE.importFile,
] as const

export interface SkillsInvokeMap {
  [SKILLS_INVOKE.list]: { args: []; result: OperationResult<readonly InstalledSkill[]> }
  [SKILLS_INVOKE.saveAll]: {
    args: [skills: readonly InstalledSkill[]]
    result: OperationResult
  }
  [SKILLS_INVOKE.importFile]: { args: []; result: OperationResult<InstalledSkill> }
}

export interface PlanetoSkillsApi {
  list(): Promise<OperationResult<readonly InstalledSkill[]>>
  saveAll(skills: readonly InstalledSkill[]): Promise<OperationResult>
  importFile(): Promise<OperationResult<InstalledSkill>>
}
