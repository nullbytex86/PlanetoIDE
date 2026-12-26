import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  browseRemoteSkills,
  fetchAndBuildRemoteSkill,
  inferSkillCategory,
  isAllowedSkillUrl,
  parseSkillFrontmatter,
  searchRemoteSkills,
} from '../../../src/main/skills/registry'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('skills.sh registry', () => {
  it('allows only https skills.sh and github.com URLs', () => {
    expect(isAllowedSkillUrl('https://skills.sh')).toBe(true)
    expect(isAllowedSkillUrl('https://www.skills.sh/vercel-labs/skills/find-skills')).toBe(true)
    expect(isAllowedSkillUrl('https://github.com/vercel-labs/skills')).toBe(true)
    expect(isAllowedSkillUrl('http://skills.sh')).toBe(false)
    expect(isAllowedSkillUrl('https://evil.example.com/skills.sh')).toBe(false)
    expect(isAllowedSkillUrl('javascript:alert(1)')).toBe(false)
  })

  it('parses YAML frontmatter and infers categories', () => {
    const md = `---
name: vercel-react-best-practices
description: "Optimize React components and hooks."
---

# React Best Practices
Use memoization carefully.`
    const parsed = parseSkillFrontmatter(md)
    expect(parsed.name).toBe('vercel-react-best-practices')
    expect(parsed.description).toBe('Optimize React components and hooks.')
    expect(parsed.body).toContain('# React Best Practices')

    expect(inferSkillCategory('react hooks performance')).toBe('Frontend')
    expect(inferSkillCategory('vitest playwright testing')).toBe('Testing')
    expect(inferSkillCategory('owasp security audit')).toBe('Security')
  })

  it('browses and normalizes catalog entries from skills.sh', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            skills: [
              {
                source: 'vercel-labs/skills',
                skillId: 'find-skills',
                name: 'find-skills',
                installs: 4200,
                isOfficial: true,
              },
              {
                source: 'not-a-github-repo',
                skillId: 'ignored',
                name: 'ignored',
                installs: 10,
              },
            ],
            total: 9641,
            page: 0,
            hasMore: true,
          }),
          { status: 200 },
        ),
      ),
    )

    const page = await browseRemoteSkills(0)
    expect(page.total).toBe(9641)
    expect(page.hasMore).toBe(true)
    expect(page.items).toHaveLength(1)
    expect(page.items[0]).toMatchObject({
      id: 'remote:vercel-labs/skills/find-skills',
      name: 'find-skills',
      source: 'vercel-labs/skills',
      installs: 4200,
      isOfficial: true,
      url: 'https://skills.sh/vercel-labs/skills/find-skills',
    })
  })

  it('searches skills.sh and downloads SKILL.md from GitHub', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.startsWith('https://skills.sh/api/search?')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              skills: [
                {
                  source: 'vercel-labs/skills',
                  skillId: 'find-skills',
                  name: 'find-skills',
                  installs: 500,
                },
              ],
              count: 1,
            }),
            { status: 200 },
          ),
        )
      }
      if (
        url ===
        'https://raw.githubusercontent.com/vercel-labs/skills/main/skills/find-skills/SKILL.md'
      ) {
        return Promise.resolve(
          new Response(
            `---\nname: find-skills\ndescription: Discover skills.\n---\nRun:\n\`\`\`bash\nnpx skills find\n\`\`\``,
            { status: 200 },
          ),
        )
      }
      return Promise.resolve(new Response('Not found', { status: 404 }))
    })
    vi.stubGlobal('fetch', fetchMock)

    const search = await searchRemoteSkills('find')
    expect(search.items).toHaveLength(1)

    const installed = await fetchAndBuildRemoteSkill({
      source: 'vercel-labs/skills',
      skillId: 'find-skills',
    })
    expect(installed.id).toBe('remote:vercel-labs/skills/find-skills')
    expect(installed.name).toBe('find-skills')
    expect(installed.description).toBe('Discover skills.')
    expect(installed.source).toBe('registry')
    expect(installed.sourceUrl).toBe('https://skills.sh/vercel-labs/skills/find-skills')
    expect(installed.sourceRepo).toBe('vercel-labs/skills')
    expect(installed.hasScripts).toBe(true)
  })
})
