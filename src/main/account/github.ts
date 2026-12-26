/**
 * Signing in to GitHub through Git's own credential helper. Git Credential Manager, a part of Git
 * for Windows, opens GitHub's page in the browser and keeps the token in Windows; PlanetoIDE only
 * borrows it for one request and never stores, logs or sends it to the renderer. Pure module (no
 * electron).
 */
import { localize } from '../core/localize'
import { findGit, gitEnvironment, runGit } from '../git/exec'
import { shellEnvironment } from '../terminal/environment'

/** The user has to get through GitHub's page, possibly with a second factor. */
const SIGN_IN_TIMEOUT_MS = 10 * 60_000
const REQUEST_TIMEOUT_MS = 20_000
const AVATAR_TIMEOUT_MS = 10_000
const AVATAR_MAX_BYTES = 256 * 1024
const AVATAR_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])

export interface GitHubUser {
  /** Never changes and is never reused, unlike the login. */
  readonly id: number
  readonly login: string
  readonly name: string | null
  /** Cached `data:image/...;base64,...` URI so the renderer needs no external image requests. */
  readonly avatarUrl?: string | null
}

export interface SignInOptions {
  /** A folder outside every repository, so that no project's Git configuration takes part. */
  readonly directory: string
  /** The account to use when Windows remembers several. */
  readonly login?: string
  readonly signal?: AbortSignal
}

export const isLogin = (value: unknown): value is string =>
  typeof value === 'string' && /^[\w-]{1,100}$/.test(value)

export const isAvatarDataUrl = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length <= 400_000 &&
  /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(value)

export function isGitHubUser(value: unknown): value is GitHubUser {
  if (typeof value !== 'object' || value === null) return false
  const { id, login, name, avatarUrl } = value as Record<string, unknown>
  return (
    Number.isSafeInteger(id) &&
    isLogin(login) &&
    (name === null || typeof name === 'string') &&
    (avatarUrl === undefined || avatarUrl === null || isAvatarDataUrl(avatarUrl))
  )
}

function resolveAvatarUrl(id: number, raw?: string | null): string {
  if (typeof raw === 'string') {
    try {
      const parsed = new URL(raw)
      if (parsed.protocol === 'https:' && parsed.hostname === 'avatars.githubusercontent.com') {
        parsed.searchParams.set('s', '96')
        return parsed.toString()
      }
    } catch {
      // Fall back to the deterministic avatar URL below.
    }
  }
  return `https://avatars.githubusercontent.com/u/${id}?s=96&v=4`
}

/** Downloads the GitHub avatar in the main process and returns it as a data URI, or `null`. */
export async function fetchGitHubAvatar(
  id: number,
  rawUrl?: string | null,
  signal?: AbortSignal,
): Promise<string | null> {
  if (!Number.isSafeInteger(id) || id <= 0) return null
  const timeout = AbortSignal.timeout(AVATAR_TIMEOUT_MS)
  try {
    const response = await fetch(resolveAvatarUrl(id, rawUrl), {
      headers: {
        Accept: 'image/*',
        'User-Agent': 'PlanetoIDE',
      },
      redirect: 'follow',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
    if (!response.ok) return null
    const mime = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() ?? ''
    if (!AVATAR_MIME_TYPES.has(mime)) return null
    const buffer = await response.arrayBuffer()
    if (buffer.byteLength === 0 || buffer.byteLength > AVATAR_MAX_BYTES) return null
    const dataUrl = `data:${mime};base64,${Buffer.from(buffer).toString('base64')}`
    return isAvatarDataUrl(dataUrl) ? dataUrl : null
  } catch {
    return null
  }
}

/** The password line of what `git credential fill` prints. */
export function credentialPassword(output: string): string | null {
  const line = output.split(/\r?\n/).find((entry) => entry.startsWith('password='))
  return line === undefined || line === 'password=' ? null : line.slice('password='.length)
}

/** `null`: GitHub does not accept the token any more. */
async function readUser(token: string, signal?: AbortSignal): Promise<GitHubUser | null> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  let response: Response
  try {
    response = await fetch('https://api.github.com/user', {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'User-Agent': 'PlanetoIDE',
      },
      redirect: 'error',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
  } catch (error) {
    throw new Error(localize('GitHub could not be reached. Check your connection.'), {
      cause: error,
    })
  }
  if (response.status === 401) return null
  const body: unknown = response.ok ? await response.json().catch(() => null) : null
  if (typeof body === 'object' && body !== null) {
    const { id, login, name, avatar_url: rawAvatarUrl } = body as Record<string, unknown>
    const user = { id, login, name: typeof name === 'string' && name !== '' ? name : null }
    if (isGitHubUser(user)) {
      const avatarUrl = await fetchGitHubAvatar(
        user.id,
        typeof rawAvatarUrl === 'string' ? rawAvatarUrl : null,
        signal,
      )
      return { ...user, avatarUrl }
    }
  }
  throw new Error(localize(`GitHub returned HTTP ${response.status}.`))
}

/** Asks in the browser only when Windows has no working sign-in yet. */
export async function signInToGitHub(options: SignInOptions): Promise<GitHubUser> {
  const { directory, login, signal } = options
  const env = gitEnvironment(shellEnvironment(process.env), directory)
  const git = await findGit(env, directory)
  if (git === null) {
    throw new Error(localize('Git was not found. Install Git for Windows to sign in.'))
  }
  const credential = (action: 'fill' | 'approve' | 'reject', input: string) =>
    runGit(git, ['credential', action], {
      cwd: directory,
      env,
      input,
      timeoutMs: SIGN_IN_TIMEOUT_MS,
      ...(signal && { signal }),
    })

  const request = `protocol=https\nhost=github.com\n${login ? `username=${login}\n` : ''}\n`
  // The second round is for a remembered token that was revoked: Git forgets it and asks again.
  for (let round = 0; round < 2; round += 1) {
    const filled = await credential('fill', request)
    const answer = filled.stdout.toString('utf8')
    const token = filled.code === 0 ? credentialPassword(answer) : null
    if (token === null) break
    const user = await readUser(token, signal)
    const stored = `${answer.trimEnd()}\n\n`
    if (user !== null) {
      await credential('approve', stored)
      return user
    }
    await credential('reject', stored)
  }
  throw new Error(localize('The GitHub sign-in was not completed.'))
}
