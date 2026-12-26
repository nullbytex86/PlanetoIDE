import type {
  InstallRemoteSkillInput,
  InstalledSkill,
  RemoteSkill,
  RemoteSkillPage,
  SkillCategory,
} from '@shared/skills'
import { localize } from '../core/localize'

export const SKILLS_REGISTRY_URL = 'https://skills.sh'
const REQUEST_TIMEOUT_MS = 12_000
const MAX_SKILL_BYTES = 128 * 1024
const USER_AGENT = 'PlanetoIDE'

const GITHUB_REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
const SKILL_ID_RE = /^[A-Za-z0-9_.:-]+$/

interface RawCatalogSkill {
  readonly id?: unknown
  readonly source?: unknown
  readonly skillId?: unknown
  readonly name?: unknown
  readonly installs?: unknown
  readonly isOfficial?: unknown
}

interface RawCatalogResponse {
  readonly skills?: unknown
  readonly total?: unknown
  readonly count?: unknown
  readonly page?: unknown
  readonly hasMore?: unknown
}

interface RawGitTreeResponse {
  readonly tree?: readonly { readonly path?: unknown; readonly type?: unknown }[]
}

export function isAllowedSkillUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:') return false
    return (
      parsed.hostname === 'skills.sh' ||
      parsed.hostname === 'www.skills.sh' ||
      parsed.hostname === 'github.com'
    )
  } catch {
    return false
  }
}

export function inferSkillCategory(text: string): SkillCategory {
  const lower = text.toLowerCase()
  if (/\b(react|vue|svelte|angular|next\.?js|tailwind|css|html|frontend|dom|browser)\b/.test(lower))
    return 'Frontend'
  if (/\b(ui|ux|design|figma|accessibility|a11y|typography|layout|theme|color)\b/.test(lower))
    return 'UI/UX'
  if (/\b(test|vitest|jest|playwright|cypress|e2e|qa|tdd|spec)\b/.test(lower)) return 'Testing'
  if (/\b(security|auth|oauth|xss|csrf|owasp|pentest|audit|encrypt|secret)\b/.test(lower))
    return 'Security'
  if (/\b(perf|performance|optimi[sz]|bundle|cache|profil|latency|benchmark)\b/.test(lower))
    return 'Performance'
  if (/\b(refactor|clean|review|lint|migrati|legacy|code[- ]quality)\b/.test(lower))
    return 'Refactoring'
  if (/\b(doc|readme|markdown|changelog|api[- ]doc|write|writing|copy)\b/.test(lower))
    return 'Documentation'
  if (/\b(game|unity|godot|unreal|fivem|roblox|shader|three\.?js|webgl)\b/.test(lower))
    return 'Game Development'
  if (/\b(api|backend|server|sql|postgres|prisma|drizzle|docker|cloud|deploy|cli|node|python|rust|go)\b/.test(lower))
    return 'Backend'
  return 'Architecture'
}

export function parseSkillFrontmatter(content: string): {
  name: string | null
  description: string | null
  body: string
} {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(content)
  if (!fm) {
    return { name: null, description: null, body: content.trim() }
  }
  const header = fm[1] ?? ''
  const body = (fm[2] ?? '').trim()
  const nameMatch = /^name:\s*(.+)$/m.exec(header)
  const descMatch = /^description:\s*(.+)$/m.exec(header)
  const clean = (raw: string) => raw.trim().replace(/^["']|["']$/g, '')
  return {
    name: nameMatch?.[1] ? clean(nameMatch[1]) : null,
    description: descMatch?.[1] ? clean(descMatch[1]) : null,
    body,
  }
}

function normalizeRemoteSkill(raw: RawCatalogSkill): RemoteSkill | null {
  const source = typeof raw.source === 'string' ? raw.source.trim() : ''
  const skillId = typeof raw.skillId === 'string' ? raw.skillId.trim() : ''
  if (!source || !skillId) return null
  if (!GITHUB_REPO_RE.test(source) || !SKILL_ID_RE.test(skillId)) return null
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : skillId
  const installs = typeof raw.installs === 'number' && Number.isFinite(raw.installs) ? raw.installs : 0
  const isOfficial = raw.isOfficial === true
  const id = `remote:${source}/${skillId}`
  return {
    id,
    skillId,
    name,
    source,
    installs,
    isOfficial,
    url: `${SKILLS_REGISTRY_URL}/${source}/${skillId}`,
  }
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`)
  }
  return (await res.json()) as T
}

async function fetchTextIfOk(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: { Accept: 'text/plain, text/markdown', 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    if (!res.ok) return null
    const text = await res.text()
    if (Buffer.byteLength(text, 'utf8') > MAX_SKILL_BYTES) {
      throw new Error('TOO_LARGE')
    }
    return text
  } catch (err) {
    if (err instanceof Error && err.message === 'TOO_LARGE') throw err
    return null
  }
}

export async function browseRemoteSkills(page = 0): Promise<RemoteSkillPage> {
  const safePage = Number.isInteger(page) && page >= 0 ? page : 0
  const data = await fetchJson<RawCatalogResponse>(
    `${SKILLS_REGISTRY_URL}/api/skills/all-time/${safePage}`,
  )
  const rawList = Array.isArray(data.skills) ? (data.skills as RawCatalogSkill[]) : []
  const items: RemoteSkill[] = []
  const seen = new Set<string>()
  for (const entry of rawList) {
    const item = normalizeRemoteSkill(entry)
    if (item && !seen.has(item.id)) {
      seen.add(item.id)
      items.push(item)
    }
  }
  return {
    items,
    total: typeof data.total === 'number' ? data.total : items.length,
    page: typeof data.page === 'number' ? data.page : safePage,
    hasMore: data.hasMore === true,
  }
}

export async function searchRemoteSkills(query: string, limit = 40): Promise<RemoteSkillPage> {
  const trimmed = query.trim()
  if (trimmed.length < 2) {
    return browseRemoteSkills(0)
  }
  const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 100)
  const data = await fetchJson<RawCatalogResponse>(
    `${SKILLS_REGISTRY_URL}/api/search?q=${encodeURIComponent(trimmed)}&limit=${safeLimit}`,
  )
  const rawList = Array.isArray(data.skills) ? (data.skills as RawCatalogSkill[]) : []
  const items: RemoteSkill[] = []
  const seen = new Set<string>()
  for (const entry of rawList) {
    const item = normalizeRemoteSkill(entry)
    if (item && !seen.has(item.id)) {
      seen.add(item.id)
      items.push(item)
    }
  }
  return {
    items,
    total: typeof data.count === 'number' ? data.count : items.length,
    page: 0,
    hasMore: false,
  }
}

function rawGithubUrl(source: string, branch: string, filePath: string): string {
  const encodedPath = filePath
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/')
  return `https://raw.githubusercontent.com/${source}/${branch}/${encodedPath}`
}

async function resolveSkillMarkdown(source: string, skillId: string): Promise<string | null> {
  const directPaths = [
    `skills/${skillId}/SKILL.md`,
    `.agents/skills/${skillId}/SKILL.md`,
    `.claude/skills/${skillId}/SKILL.md`,
    `${skillId}/SKILL.md`,
  ]
  for (const branch of ['main', 'master']) {
    for (const relPath of directPaths) {
      const text = await fetchTextIfOk(rawGithubUrl(source, branch, relPath))
      if (text) return text
    }
  }

  // Fallback: inspect repository tree via GitHub API to locate matching SKILL.md
  try {
    const tree = await fetchJson<RawGitTreeResponse>(
      `https://api.github.com/repos/${source}/git/trees/HEAD?recursive=1`,
    )
    const skillFiles = (tree.tree ?? [])
      .filter(
        (entry): entry is { readonly path: string; readonly type?: string } =>
          typeof entry.path === 'string' &&
          (entry.path === 'SKILL.md' || entry.path.endsWith('/SKILL.md')),
      )
      .map((entry) => entry.path)

    if (skillFiles.length === 0) return null

    const targetLower = skillId.toLowerCase()
    const scored = [...skillFiles].sort((a, b) => scorePath(b, targetLower) - scorePath(a, targetLower))

    for (const candidate of scored.slice(0, 8)) {
      const text =
        (await fetchTextIfOk(rawGithubUrl(source, 'main', candidate))) ??
        (await fetchTextIfOk(rawGithubUrl(source, 'master', candidate)))
      if (!text) continue
      if (scored.length === 1) return text
      const { name } = parseSkillFrontmatter(text)
      if (
        (name && name.toLowerCase() === targetLower) ||
        scorePath(candidate, targetLower) >= 50
      ) {
        return text
      }
    }
  } catch {
    // Ignore tree API errors (e.g. rate limit) and fall through to root SKILL.md check
  }

  // Final check: single-skill repo with root SKILL.md
  for (const branch of ['main', 'master']) {
    const text = await fetchTextIfOk(rawGithubUrl(source, branch, 'SKILL.md'))
    if (text) return text
  }

  return null
}

function scorePath(filePath: string, targetLower: string): number {
  const parts = filePath.toLowerCase().split('/')
  const folder = parts.length >= 2 ? (parts[parts.length - 2] ?? '') : ''
  if (folder === targetLower) return 100
  if (folder && targetLower.endsWith(`-${folder}`)) return 80
  if (folder && folder.endsWith(`-${targetLower}`)) return 70
  if (folder && (targetLower.includes(folder) || folder.includes(targetLower))) return 50
  if (filePath === 'SKILL.md') return 10
  return 0
}

export async function fetchAndBuildRemoteSkill(
  input: InstallRemoteSkillInput,
): Promise<InstalledSkill> {
  const source = input.source.trim()
  const skillId = input.skillId.trim()
  if (!GITHUB_REPO_RE.test(source) || !SKILL_ID_RE.test(skillId)) {
    throw new Error('INVALID_SOURCE')
  }

  const markdown = await resolveSkillMarkdown(source, skillId)
  if (!markdown) {
    throw new Error('NOT_FOUND')
  }

  const parsed = parseSkillFrontmatter(markdown)
  const name = parsed.name ?? input.name?.trim() ?? skillId
  const description =
    parsed.description ?? localize('Installed from skills.sh ({0}).').replace('{0}', source)
  const hasScripts = /```(?:bash|sh|powershell|ps1|cmd|bat)\b/i.test(parsed.body)
  const category = inferSkillCategory(`${name} ${skillId} ${description}`)

  return {
    id: `remote:${source}/${skillId}`,
    name,
    description,
    category,
    scope: 'global',
    enabled: true,
    favorite: false,
    instructions: parsed.body,
    source: 'registry',
    sourceUrl: `${SKILLS_REGISTRY_URL}/${source}/${skillId}`,
    sourceRepo: source,
    hasScripts,
    installedAt: Date.now(),
  }
}
