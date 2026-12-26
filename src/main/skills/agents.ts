import {
  cp,
  lstat,
  mkdir,
  readdir,
  readFile,
  realpath,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  SKILL_AGENTS,
  skillFolderName,
  type AgentSkill,
  type AgentSkillRef,
  type SkillAgent,
  type SkillContent,
  type SkillDeployResult,
} from '@shared/skills'
import { parseSkillFrontmatter } from './registry'

const MAX_SKILL_BYTES = 128 * 1024

interface SkillRoot {
  readonly dir: string
  readonly shared: boolean
}

/** The directories each AI reads user skills from. New skills go to the first one. */
export function skillRoots(
  home = homedir(),
  env: NodeJS.ProcessEnv = process.env,
): Readonly<Record<SkillAgent, readonly SkillRoot[]>> {
  const own = (...parts: string[]): SkillRoot => ({ dir: join(...parts), shared: false })
  const shared: SkillRoot = { dir: join(home, '.agents', 'skills'), shared: true }
  return {
    claude: [own(env['CLAUDE_CONFIG_DIR'] || join(home, '.claude'), 'skills')],
    codex: [own(env['CODEX_HOME'] || join(home, '.codex'), 'skills'), shared],
    gemini: [
      own(home, '.gemini', 'config', 'skills'),
      own(home, '.gemini', 'antigravity-cli', 'skills'),
    ],
    opencode: [own(home, '.config', 'opencode', 'skills'), shared],
  }
}

export type SkillRoots = ReturnType<typeof skillRoots>

/** A plain folder name: never a path, never hidden. */
const isFolderName = (folder: string): boolean => /^(?!\.)[^/\\:]+$/.test(folder)

const exists = (path: string): Promise<boolean> =>
  lstat(path).then(
    () => true,
    () => false,
  )

/** `description: >` and `|` continue on the indented lines below. */
function blockDescription(markdown: string): string {
  const block = /^description:[ \t]*[>|][+-]?[ \t]*\r?\n((?:[ \t]+.*(?:\r?\n|$))+)/m.exec(markdown)
  return block?.[1]?.replace(/\s+/g, ' ').trim() ?? ''
}

async function readSkill(
  path: string,
): Promise<{ name: string | null; description: string } | null> {
  try {
    const file = join(path, 'SKILL.md')
    const info = await stat(file)
    if (info.size > MAX_SKILL_BYTES) return { name: null, description: '' }
    const markdown = await readFile(file, 'utf8')
    const parsed = parseSkillFrontmatter(markdown)
    return {
      name: parsed.name,
      description: blockDescription(markdown) || (parsed.description ?? ''),
    }
  } catch {
    return null
  }
}

export async function listAgentSkills(
  agent: SkillAgent,
  roots: SkillRoots,
): Promise<readonly AgentSkill[]> {
  const found: AgentSkill[] = []
  for (const [root, { dir, shared }] of roots[agent].entries()) {
    const folders = await readdir(dir).catch(() => [])
    for (const folder of folders) {
      if (!isFolderName(folder)) continue
      const skill = await readSkill(join(dir, folder))
      if (!skill) continue
      const { name, description } = skill
      found.push({ agent, root, folder, shared, name: name ?? folder, description })
    }
  }
  return found.sort((a, b) => a.name.localeCompare(b.name))
}

/** Runs `write` for every agent that has no skill in a folder of this name yet. */
async function addToAgents(
  folder: string,
  agents: readonly SkillAgent[],
  roots: SkillRoots,
  write: (target: string) => Promise<void>,
): Promise<SkillDeployResult> {
  const added: SkillAgent[] = []
  const skipped: SkillAgent[] = []
  for (const agent of SKILL_AGENTS.filter((id) => agents.includes(id))) {
    const present = await Promise.all(roots[agent].map(({ dir }) => exists(join(dir, folder))))
    const [primary] = roots[agent]
    if (!primary || present.includes(true)) {
      skipped.push(agent)
      continue
    }
    await mkdir(primary.dir, { recursive: true })
    await write(join(primary.dir, folder))
    added.push(agent)
  }
  return { added, skipped }
}

export async function deploySkill(
  skill: SkillContent,
  agents: readonly SkillAgent[],
  roots: SkillRoots,
): Promise<SkillDeployResult> {
  const folder = skillFolderName(skill.name)
  // A JSON string is a valid quoted YAML value.
  const description = JSON.stringify(skill.description.replace(/\s+/g, ' ').trim())
  const markdown = `---\nname: ${folder}\ndescription: ${description}\n---\n\n${skill.instructions}\n`
  if (Buffer.byteLength(markdown) > MAX_SKILL_BYTES) throw new Error('TOO_LARGE')
  return addToAgents(folder, agents, roots, async (target) => {
    await mkdir(target)
    await writeFile(join(target, 'SKILL.md'), markdown, 'utf8')
  })
}

function skillPath(ref: AgentSkillRef, roots: SkillRoots): string {
  const root = roots[ref.agent]?.[ref.root]
  if (!root || !isFolderName(ref.folder)) throw new Error('NOT_FOUND')
  return join(root.dir, ref.folder)
}

/** Copies the whole skill folder, with its scripts and references. */
export async function copySkill(
  from: AgentSkillRef,
  agents: readonly SkillAgent[],
  roots: SkillRoots,
): Promise<SkillDeployResult> {
  const source = await realpath(skillPath(from, roots))
  return addToAgents(from.folder, agents, roots, (target) =>
    cp(source, target, {
      recursive: true,
      // A link inside a downloaded skill could point at any file of the user.
      filter: async (path) => !(await lstat(path)).isSymbolicLink(),
    }),
  )
}

/** A linked skill loses only the link; a real folder goes to the recycle bin. */
export async function removeSkill(
  ref: AgentSkillRef,
  roots: SkillRoots,
  trash: (path: string) => Promise<void>,
): Promise<void> {
  const path = skillPath(ref, roots)
  if ((await lstat(path)).isSymbolicLink()) await unlink(path)
  else await trash(path)
}
