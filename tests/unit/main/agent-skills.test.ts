import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  copySkill,
  deploySkill,
  listAgentSkills,
  removeSkill,
  skillRoots,
  type SkillRoots,
} from '../../../src/main/skills/agents'

const skill = { name: 'Find Skills', description: 'Finds: "skills"', instructions: '# Body' }

let home: string
let roots: SkillRoots

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'planeto-skills-'))
  roots = skillRoots(home, {})
})

afterEach(() => rm(home, { recursive: true, force: true }))

describe('skills of the AI programs', () => {
  it('writes a skill only for the chosen AI and leaves an existing one alone', async () => {
    expect(await deploySkill(skill, ['claude'], roots)).toEqual({ added: ['claude'], skipped: [] })
    expect(await deploySkill(skill, ['claude'], roots)).toEqual({ added: [], skipped: ['claude'] })

    const file = join(home, '.claude', 'skills', 'find-skills', 'SKILL.md')
    expect(await readFile(file, 'utf8')).toContain('name: find-skills')
    expect(await listAgentSkills('claude', roots)).toHaveLength(1)
    expect(await listAgentSkills('codex', roots)).toEqual([])
  })

  it('lists the shared folder and copies a whole skill to another AI', async () => {
    const source = join(home, '.agents', 'skills', 'shared-one')
    await mkdir(source, { recursive: true })
    await writeFile(
      join(source, 'SKILL.md'),
      '---\nname: shared-one\ndescription: >\n  Two\n  lines\n---\n',
    )
    await writeFile(join(source, 'run.sh'), 'echo')

    const [listed] = await listAgentSkills('codex', roots)
    expect(listed).toMatchObject({ name: 'shared-one', description: 'Two lines', shared: true })

    if (!listed) return
    await copySkill(listed, ['claude'], roots)
    const copied = join(home, '.claude', 'skills', 'shared-one', 'run.sh')
    expect(await readFile(copied, 'utf8')).toBe('echo')
  })

  it('removes only a folder inside a skill directory', async () => {
    const trash = vi.fn().mockResolvedValue(undefined)
    await deploySkill(skill, ['gemini'], roots)

    await expect(
      removeSkill({ agent: 'gemini', root: 0, folder: '..' }, roots, trash),
    ).rejects.toThrow('NOT_FOUND')
    await removeSkill({ agent: 'gemini', root: 0, folder: 'find-skills' }, roots, trash)

    expect(trash).toHaveBeenCalledExactlyOnceWith(
      join(home, '.gemini', 'config', 'skills', 'find-skills'),
    )
  })
})
