import { SKILLS_INVOKE, type PlanetoSkillsApi } from '@shared/skills'
import { invoke } from './bridge'

export const skillsApi: PlanetoSkillsApi = {
  list: () => invoke(SKILLS_INVOKE.list),
  saveAll: (skills) => invoke(SKILLS_INVOKE.saveAll, skills),
  importFile: () => invoke(SKILLS_INVOKE.importFile),
}
