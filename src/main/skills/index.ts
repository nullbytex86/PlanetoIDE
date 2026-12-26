import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { dialog, shell, type BrowserWindow } from 'electron'
import {
  SKILLS_INVOKE,
  SKILLS_INVOKE_ALLOWLIST,
  type InstallRemoteSkillInput,
  type InstalledSkill,
  type SkillsInvokeMap,
  SKILL_AGENTS,
  type AgentSkillRef,
  type SkillAgent,
  type SkillContent,
} from '@shared/skills'
import type { AiProviderId } from '@shared/ai'
import { detectAiClis } from '../ai/cliSessions'
import { copySkill, deploySkill, listAgentSkills, removeSkill, skillRoots } from './agents'
import { failure, success } from '../core/ipc-guard'
import type { ToolDomain } from '../core/tool-domain'
import { localize } from '../core/localize'
import {
  browseRemoteSkills,
  fetchAndBuildRemoteSkill,
  inferSkillCategory,
  isAllowedSkillUrl,
  parseSkillFrontmatter,
  searchRemoteSkills,
} from './registry'

const MAX_SKILL_BYTES = 128 * 1024
const MAX_LIBRARY_BYTES = 16 * 1024 * 1024
const isEmpty = (args: readonly unknown[]): args is [] => args.length === 0
const isSkillArray = (args: readonly unknown[]): args is [readonly InstalledSkill[]] =>
  args.length === 1 && Array.isArray(args[0])
const isOptionalPage = (args: readonly unknown[]): args is [page?: number] =>
  args.length === 0 || (args.length === 1 && (args[0] === undefined || typeof args[0] === 'number'))
const isQuery = (args: readonly unknown[]): args is [string] =>
  args.length === 1 && typeof args[0] === 'string'
const isRemoteInput = (args: readonly unknown[]): args is [InstallRemoteSkillInput] => {
  if (args.length !== 1 || typeof args[0] !== 'object' || args[0] === null) return false
  const rec = args[0] as Record<string, unknown>
  return (
    typeof rec.source === 'string' &&
    typeof rec.skillId === 'string' &&
    (rec.name === undefined || typeof rec.name === 'string')
  )
}
const isUrlArg = (args: readonly unknown[]): args is [string] =>
  args.length === 1 && typeof args[0] === 'string'

const AGENT_PROVIDERS: Readonly<Record<SkillAgent, AiProviderId>> = {
  claude: 'anthropic',
  codex: 'openai',
  gemini: 'gemini',
  opencode: 'deepseek',
}

const isRecordArg = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null
const isAgent = (value: unknown): value is SkillAgent =>
  (SKILL_AGENTS as readonly unknown[]).includes(value)
const isAgentList = (value: unknown): boolean => Array.isArray(value) && value.every(isAgent)
const isRef = (value: unknown): boolean =>
  isRecordArg(value) &&
  isAgent(value['agent']) &&
  Number.isInteger(value['root']) &&
  typeof value['folder'] === 'string'
const isDeployArgs = (args: readonly unknown[]): args is [SkillContent, readonly SkillAgent[]] => {
  const [skill, agents] = args
  return (
    args.length === 2 &&
    isRecordArg(skill) &&
    ['name', 'description', 'instructions'].every((key) => typeof skill[key] === 'string') &&
    isAgentList(agents)
  )
}
const isCopyArgs = (args: readonly unknown[]): args is [AgentSkillRef, readonly SkillAgent[]] =>
  args.length === 2 && isRef(args[0]) && isAgentList(args[1])
const isRefArgs = (args: readonly unknown[]): args is [AgentSkillRef] =>
  args.length === 1 && isRef(args[0])

function parseSkillMarkdown(fileName: string, content: string): InstalledSkill {
  const parsed = parseSkillFrontmatter(content)
  const name = parsed.name ?? basename(fileName, '.md')
  const description = parsed.description ?? localize('Imported local SKILL.md instructions.')
  const hasScripts = /```(?:bash|sh|powershell|ps1|cmd|bat)\b/i.test(parsed.body)
  return {
    id: `imported-${Date.now().toString(36)}`,
    name,
    description,
    category: inferSkillCategory(`${name} ${description}`),
    scope: 'global',
    enabled: true,
    favorite: false,
    instructions: parsed.body,
    source: 'imported',
    hasScripts,
    installedAt: Date.now(),
  }
}

export function createSkillsDomain(
  userDataDir: string,
  getWindow: () => BrowserWindow | null,
): ToolDomain<SkillsInvokeMap> {
  const filePath = join(userDataDir, 'skills.json')

  return {
    allowlist: SKILLS_INVOKE_ALLOWLIST,
    onWorkspaceClosed: () => undefined,
    validators: {
      [SKILLS_INVOKE.agents]: isEmpty,
      [SKILLS_INVOKE.deploy]: isDeployArgs,
      [SKILLS_INVOKE.copy]: isCopyArgs,
      [SKILLS_INVOKE.removeFromAgent]: isRefArgs,
      [SKILLS_INVOKE.list]: isEmpty,
      [SKILLS_INVOKE.saveAll]: isSkillArray,
      [SKILLS_INVOKE.importFile]: isEmpty,
      [SKILLS_INVOKE.browse]: isOptionalPage,
      [SKILLS_INVOKE.search]: isQuery,
      [SKILLS_INVOKE.installRemote]: isRemoteInput,
      [SKILLS_INVOKE.openUrl]: isUrlArg,
    },
    handlers: {
      [SKILLS_INVOKE.agents]: async () => {
        try {
          const roots = skillRoots()
          const clis = await detectAiClis()
          return success(
            await Promise.all(
              SKILL_AGENTS.map(async (agent) => ({
                agent,
                detected: clis.some(
                  (cli) => cli.providerId === AGENT_PROVIDERS[agent] && cli.installed,
                ),
                skills: await listAgentSkills(agent, roots),
              })),
            ),
          )
        } catch {
          return failure('IO_ERROR', 'Could not read the skills of the AI programs.')
        }
      },
      [SKILLS_INVOKE.deploy]: async (skill, agents) => {
        try {
          return success(await deploySkill(skill, agents, skillRoots()))
        } catch {
          return failure('IO_ERROR', 'Could not add the skill to the AI.')
        }
      },
      [SKILLS_INVOKE.copy]: async (from, agents) => {
        try {
          return success(await copySkill(from, agents, skillRoots()))
        } catch {
          return failure('IO_ERROR', 'Could not add the skill to the AI.')
        }
      },
      [SKILLS_INVOKE.removeFromAgent]: async (ref) => {
        try {
          await removeSkill(ref, skillRoots(), (path) => shell.trashItem(path))
          return success()
        } catch {
          return failure('IO_ERROR', 'Could not remove the skill from the AI.')
        }
      },
      [SKILLS_INVOKE.list]: async () => {
        try {
          const parsed = JSON.parse(await readFile(filePath, 'utf8')) as unknown
          return success(Array.isArray(parsed) ? (parsed as InstalledSkill[]) : [])
        } catch {
          return success([])
        }
      },
      [SKILLS_INVOKE.saveAll]: async (skills) => {
        try {
          const json = JSON.stringify(skills, null, 2)
          if (Buffer.byteLength(json) > MAX_LIBRARY_BYTES) {
            return failure('TOO_LARGE', 'Skills exceed the 16 MB limit.')
          }
          await mkdir(userDataDir, { recursive: true })
          const tmp = `${filePath}.tmp`
          await writeFile(tmp, json, 'utf8')
          await rename(tmp, filePath)
          return success()
        } catch {
          return failure('IO_ERROR', 'Skills could not be saved.')
        }
      },
      [SKILLS_INVOKE.importFile]: async () => {
        const win = getWindow()
        const opts = {
          title: localize('Import SKILL.md'),
          properties: ['openFile' as const],
          filters: [{ name: localize('Markdown Skill'), extensions: ['md'] }],
        }
        const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
        const chosen = res.filePaths[0]
        if (res.canceled || !chosen) return failure('CANCELLED', 'No skill file was selected.')
        try {
          const info = await stat(chosen)
          if (info.size > MAX_SKILL_BYTES) {
            return failure('TOO_LARGE', 'The skill file exceeds the 128 KB limit.')
          }
          const text = await readFile(chosen, 'utf8')
          return success(parseSkillMarkdown(basename(chosen), text))
        } catch {
          return failure('IO_ERROR', 'Could not read the selected skill file.')
        }
      },
      [SKILLS_INVOKE.browse]: async (page) => {
        try {
          return success(await browseRemoteSkills(page ?? 0))
        } catch {
          return failure('IO_ERROR', 'Could not load skills from skills.sh.')
        }
      },
      [SKILLS_INVOKE.search]: async (query) => {
        try {
          return success(await searchRemoteSkills(query))
        } catch {
          return failure('IO_ERROR', 'Could not search skills on skills.sh.')
        }
      },
      [SKILLS_INVOKE.installRemote]: async (input) => {
        try {
          return success(await fetchAndBuildRemoteSkill(input))
        } catch (err) {
          if (err instanceof Error && err.message === 'TOO_LARGE') {
            return failure('TOO_LARGE', 'The skill file exceeds the 128 KB limit.')
          }
          if (err instanceof Error && err.message === 'NOT_FOUND') {
            return failure('NOT_FOUND', 'Could not find SKILL.md in that repository.')
          }
          return failure('IO_ERROR', 'Could not download the skill from skills.sh.')
        }
      },
      [SKILLS_INVOKE.openUrl]: async (url) => {
        if (!isAllowedSkillUrl(url)) {
          return failure('INVALID_ARGUMENT', 'Only skills.sh and GitHub links can be opened.')
        }
        await shell.openExternal(url)
        return success()
      },
    },
  }
}
