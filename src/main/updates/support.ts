/** Version comparison, release notes and error classification. Pure module (no electron). */
import type {
  ReleaseHistoryEntry,
  ReleaseNoteLine,
  UpdateErrorCode,
  UpdateState,
} from '@shared/updates'

const MAX_NOTE_LINES = 60
const HTML_TAG =
  /<!--[\s\S]*?-->|<\/?(?:a|b|i|p|br|hr|ul|ol|li|em|kbd|del|ins|sub|sup|div|img|pre|tt|code|span|strong|table|thead|tbody|tr|td|th|h[1-6]|input|script|style|iframe|details|summary|blockquote)\b[^>]*>/gi

function parts(version: string): { core: number[]; pre: string[] } {
  const clean = version.trim().replace(/^v/i, '').split('+')[0] ?? ''
  const dash = clean.indexOf('-')
  const core = (dash < 0 ? clean : clean.slice(0, dash)).split('.')
  return {
    core: [0, 1, 2].map((i) => Number.parseInt(core[i] ?? '0', 10) || 0),
    pre: dash < 0 ? [] : clean.slice(dash + 1).split('.'),
  }
}

/** Semantic version order: negative when `a` is older than `b`. */
export function compareVersions(a: string, b: string): number {
  const x = parts(a)
  const y = parts(b)
  for (let i = 0; i < 3; i++) {
    const difference = (x.core[i] ?? 0) - (y.core[i] ?? 0)
    if (difference !== 0) return difference
  }
  // A release is newer than any prerelease of the same number.
  if (x.pre.length === 0 || y.pre.length === 0) return y.pre.length - x.pre.length
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i]
    const q = y.pre[i]
    if (p === undefined) return -1
    if (q === undefined) return 1
    const numeric = /^\d+$/.test(p) && /^\d+$/.test(q)
    const difference = numeric ? Number(p) - Number(q) : p.localeCompare(q)
    if (difference !== 0) return difference
  }
  return 0
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
}

/**
 * GitHub's release feed delivers HTML, the changelog file Markdown. Both become plain lines, so
 * that the renderer never has to insert markup.
 */
export function releaseNoteLines(input: string): ReleaseNoteLine[] {
  const text = input
    // A bullet wrapped over several Markdown lines is one item.
    .replace(/^([ \t]*[-*•] .*(?:\r?\n[ \t]+(?![-*•] )[^\s<].*)+)/gm, (item) =>
      item.replace(/\r?\n[ \t]+/g, ' '),
    )
    .replace(/<li[^>]*>\s*/gi, '\n- ')
    .replace(/<h[1-6][^>]*>\s*/gi, '\n## ')
    .replace(/<\/(p|li|h[1-6]|ul|ol|div)>|<br\s*\/?>/gi, '\n')
    // Known tags only: text such as `Setup-<version>.exe` is not markup.
    .replace(HTML_TAG, '')
    .replace(/&#(\d+);/g, (all, code: string) =>
      // Out of range numbers would throw; the feed is remote text.
      Number(code) <= 0x10ffff ? String.fromCodePoint(Number(code)) : all,
    )
    .replace(/&([a-z]+);/gi, (all, name: string) => ENTITIES[name.toLowerCase()] ?? all)

  const lines: ReleaseNoteLine[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw
      .trim()
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    if (line === '' || /^(-{3,}|\*{3,})$/.test(line)) continue
    if (line.startsWith('#')) lines.push({ kind: 'heading', text: line.replace(/^#+\s*/, '') })
    else if (/^[-*•]\s+/.test(line))
      lines.push({ kind: 'item', text: line.replace(/^[-*•]\s+/, '') })
    else lines.push({ kind: 'text', text: line })
    if (lines.length === MAX_NOTE_LINES) break
  }
  return lines
}

/** The `## [1.2.3]` section of a Keep-a-Changelog file, or nothing. */
export function changelogSection(changelog: string, version: string): ReleaseNoteLine[] {
  const lines = changelog.split(/\r?\n/)
  const start = lines.findIndex(
    (line) => line.startsWith('## ') && line.replace(/[[\]]/g, '').split(/\s+/)[1] === version,
  )
  if (start < 0) return []
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((line) => line.startsWith('## '))
  return releaseNoteLines(rest.slice(0, end < 0 ? undefined : end).join('\n'))
}

/** Every released version of a Keep-a-Changelog file, in the file's order (newest first). */
export function releaseHistory(changelog: string): ReleaseHistoryEntry[] {
  const history: ReleaseHistoryEntry[] = []
  for (const line of changelog.split(/\r?\n/)) {
    const heading = /^## \[?(\d+\.\d+\.\d+[\w.+-]*)\]?(?:\s+-\s+(\d{4}-\d{2}-\d{2}))?/.exec(line)
    const version = heading?.[1]
    if (version === undefined) continue
    history.push({
      version,
      date: heading?.[2] ?? null,
      notes: changelogSection(changelog, version),
    })
  }
  return history
}

/** The state with the notes of those versions that the translated changelog describes. */
export function withTranslatedNotes(state: UpdateState, changelog: string): UpdateState {
  const translate = <T extends { version: string; notes: readonly ReleaseNoteLine[] }>(
    value: T | null,
  ): T | null => {
    if (value === null) return null
    const notes = changelogSection(changelog, value.version)
    return notes.length > 0 ? { ...value, notes } : value
  }
  return { ...state, release: translate(state.release), whatsNew: translate(state.whatsNew) }
}

/** The history of `english`, with the notes `translated` has for a version. */
export function translatedHistory(english: string, translated: string): ReleaseHistoryEntry[] {
  return releaseHistory(english).map((entry) => {
    const notes = changelogSection(translated, entry.version)
    return notes.length > 0 ? { ...entry, notes } : entry
  })
}

export function classifyUpdateError(error: unknown, during: 'check' | 'download'): UpdateErrorCode {
  const { code = '', message = String(error) } = (error ?? {}) as {
    code?: string
    message?: string
  }
  const text = `${code} ${message}`
  if (/ERR_UPDATER_INVALID_SIGNATURE|not signed by the application owner/i.test(text)) {
    return 'signature'
  }
  if (/ERR_CHECKSUM_MISMATCH|checksum mismatch/i.test(text)) return 'corrupted'
  if (
    /INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|ENOTFOUND|EAI_AGAIN|NETWORK_CHANGED|ADDRESS_UNREACHABLE|PROXY_CONNECTION_FAILED|TUNNEL_CONNECTION_FAILED/i.test(
      text,
    )
  ) {
    return during === 'download' ? 'download-interrupted' : 'offline'
  }
  if (/LATEST_VERSION_NOT_FOUND|CHANNEL_FILE_NOT_FOUND|NO_PUBLISHED_VERSIONS/i.test(text)) {
    return 'not-published'
  }
  if (/\b(403|429|500|502|503|504)\b|CONNECTION_REFUSED|ECONNREFUSED/i.test(text)) {
    return 'github-unavailable'
  }
  if (
    /CONNECTION_(RESET|CLOSED|ABORTED)|ECONNRESET|TIMED_OUT|ETIMEDOUT|CONTENT_LENGTH_MISMATCH|INCOMPLETE_CHUNKED_ENCODING|aborted/i.test(
      text,
    )
  ) {
    return during === 'download' ? 'download-interrupted' : 'github-unavailable'
  }
  return 'unknown'
}
