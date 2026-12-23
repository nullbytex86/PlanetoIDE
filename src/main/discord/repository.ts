/**
 * Public web address of the project's repository. Reads `.git/config` as text: no Git process, no
 * hooks and no code of the opened project. Pure Node (no electron).
 */
import { lstat, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const MAX_CONFIG_BYTES = 256 * 1024
const PROBE_TIMEOUT_MS = 8_000

/** Hosts asked whether the repository is public. Others never get a request nor a button. */
const HOSTS = new Set(['github.com', 'gitlab.com', 'bitbucket.org', 'codeberg.org'])

const SEGMENT = /^[A-Za-z0-9_.-]+$/

/** The URL of `origin`, as written in the config. */
export function originUrl(config: string): string | null {
  let inOrigin = false
  for (const raw of config.split(/\r?\n/)) {
    const line = raw.trim()
    if (line.startsWith('[')) inOrigin = /^\[remote\s+"origin"\]/i.test(line)
    else if (inOrigin) {
      const match = /^url\s*=\s*"?([^"]+?)"?$/i.exec(line)
      if (match?.[1]) return match[1]
    }
  }
  return null
}

/** `https://host/owner/repo` without credentials, port or query; `null` for anything unknown. */
export function webUrl(remote: string): string | null {
  let host: string
  let path: string
  const scp = /^(?:[^@/\s]+@)?([^:/\s]+):(?!\/)(.+)$/.exec(remote)
  if (scp?.[1] && scp[2]) {
    host = scp[1]
    path = scp[2]
  } else {
    let url: URL
    try {
      url = new URL(remote)
    } catch {
      return null
    }
    if (!['https:', 'http:', 'ssh:', 'git:'].includes(url.protocol)) return null
    host = url.hostname
    path = url.pathname
  }
  host = host.toLowerCase()
  if (!HOSTS.has(host)) return null
  const segments = path
    .replace(/^\/+|\/+$/g, '')
    .replace(/\.git$/i, '')
    .split('/')
  const allowsGroups = host === 'gitlab.com'
  if (segments.length < 2 || (segments.length > 2 && !allowsGroups)) return null
  if (!segments.every((part) => SEGMENT.test(part) && part !== '.' && part !== '..')) return null
  return `https://${host}/${segments.join('/')}`
}

/** Asked without any credentials: only a public repository answers 200. */
async function isPublic(url: string, request: typeof fetch): Promise<boolean> {
  try {
    const response = await request(url, {
      method: 'HEAD',
      redirect: 'manual',
      credentials: 'omit',
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    })
    return response.status === 200
  } catch {
    return false
  }
}

export async function publicRepositoryUrl(
  root: string,
  request: typeof fetch = fetch,
): Promise<string | null> {
  try {
    const directory = await lstat(join(root, '.git'))
    if (!directory.isDirectory()) return null
    const path = join(root, '.git', 'config')
    const file = await lstat(path)
    if (!file.isFile() || file.size > MAX_CONFIG_BYTES) return null
    const remote = originUrl(await readFile(path, 'utf8'))
    const url = remote === null ? null : webUrl(remote)
    return url !== null && (await isPublic(url, request)) ? url : null
  } catch {
    return null
  }
}
