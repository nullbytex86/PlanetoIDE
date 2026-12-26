import { SKILLS_INVOKE, type PlanetoSkillsApi } from '@shared/skills'
import { invoke } from './bridge'

export const skillsApi: PlanetoSkillsApi = {
  agents: () => invoke(SKILLS_INVOKE.agents),
  deploy: (skill, agents) => invoke(SKILLS_INVOKE.deploy, skill, agents),
  copy: (from, agents) => invoke(SKILLS_INVOKE.copy, from, agents),
  removeFromAgent: (skill) => invoke(SKILLS_INVOKE.removeFromAgent, skill),
  list: () => invoke(SKILLS_INVOKE.list),
  saveAll: (skills) => invoke(SKILLS_INVOKE.saveAll, skills),
  importFile: () => invoke(SKILLS_INVOKE.importFile),
  browse: (page) => invoke(SKILLS_INVOKE.browse, page),
  search: (query) => invoke(SKILLS_INVOKE.search, query),
  installRemote: (input) => invoke(SKILLS_INVOKE.installRemote, input),
  openUrl: (url) => invoke(SKILLS_INVOKE.openUrl, url),
}
