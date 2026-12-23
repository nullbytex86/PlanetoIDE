/**
 * LSP answers (0-based, unchecked) to the contract (1-based). Both count UTF-16 units. Pure
 * module.
 */
import {
  LANGUAGE_LIMITS,
  type LanguageCompletionItem,
  type LanguageCompletionList,
  type LanguageHover,
  type LanguageTextEdit,
} from '@shared/language'
import type {
  Diagnostic,
  DiagnosticSeverity,
  TextPosition,
  TextRange,
  WorkspacePath,
} from '@shared/types'
import { isRecord } from './rpc'
import type { Sanitize } from './sanitize'

type CompletionKind = LanguageCompletionItem['kind']

/** Indexed by the LSP `CompletionItemKind`. */
const COMPLETION_KINDS: readonly CompletionKind[] = [
  'text', // 0, unused
  'text',
  'method',
  'function',
  'method', // constructor
  'field',
  'variable',
  'class',
  'interface',
  'module',
  'property',
  'constant', // unit
  'constant', // value
  'enum',
  'keyword',
  'text', // snippet
  'constant', // color
  'file',
  'variable', // reference
  'folder',
  'enum-member',
  'constant',
  'class', // struct
  'variable', // event
  'keyword', // operator
  'type-parameter',
]

const SEVERITIES: readonly DiagnosticSeverity[] = ['error', 'error', 'warning', 'info', 'hint']

function toPosition(value: unknown): TextPosition | null {
  if (!isRecord(value)) return null
  const { line, character } = value
  if (typeof line !== 'number' || typeof character !== 'number') return null
  if (!Number.isSafeInteger(line) || !Number.isSafeInteger(character)) return null
  if (line < 0 || character < 0) return null
  return { line: line + 1, column: character + 1 }
}

export function toRange(value: unknown): TextRange | null {
  if (!isRecord(value)) return null
  const start = toPosition(value.start)
  const end = toPosition(value.end)
  return start && end ? { start, end } : null
}

function asArray(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : []
}

export function translateDiagnostics(
  path: WorkspacePath,
  value: unknown,
  sanitize: Sanitize,
): Diagnostic[] {
  const result: Diagnostic[] = []
  for (const item of asArray(value)) {
    if (result.length >= LANGUAGE_LIMITS.diagnosticsPerFile) break
    if (!isRecord(item) || typeof item.message !== 'string') continue
    const range = toRange(item.range)
    if (!range) continue
    const severity = typeof item.severity === 'number' ? SEVERITIES[item.severity] : undefined
    result.push({
      path,
      range,
      severity: severity ?? 'error',
      message: sanitize(item.message),
      origin: 'typescript',
    })
  }
  return result
}

/** `MarkupContent`, `MarkedString` or a list of them, as Markdown. */
function toMarkdown(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) {
    return value
      .map(toMarkdown)
      .filter((part) => part !== '')
      .join('\n\n')
  }
  if (!isRecord(value) || typeof value.value !== 'string') return ''
  if (typeof value.language !== 'string') return value.value
  return `\`\`\`${value.language}\n${value.value}\n\`\`\``
}

export function translateHover(value: unknown, sanitize: Sanitize): LanguageHover | null {
  if (!isRecord(value)) return null
  const markdown = sanitize(toMarkdown(value.contents))
  return markdown === '' ? null : { markdown, range: toRange(value.range) }
}

const WORD_CHARACTER = /^[$_\p{L}\p{N}]$/u
const MAX_WORD_CHARS = 1000

/**
 * The word left of the cursor, for narrowing long completion lists. Scans backwards: an
 * end-anchored pattern is quadratic on a long line.
 */
export function wordBefore(content: string, line: number, column: number): string {
  const text = content.split('\n')[line - 1]?.slice(0, column - 1) ?? ''
  let start = text.length
  while (start > 0 && text.length - start < MAX_WORD_CHARS) {
    // A surrogate pair is one character.
    const pair = start > 1 ? text.codePointAt(start - 2) : undefined
    const width = pair !== undefined && pair > 0xffff ? 2 : 1
    if (!WORD_CHARACTER.test(text.slice(start - width, start))) break
    start -= width
  }
  return text.slice(start)
}

function isSubsequence(prefix: string, text: string): boolean {
  let found = 0
  for (const character of text) {
    if (found === prefix.length) break
    if (character === prefix[found]) found += 1
  }
  return found === prefix.length
}

function toCompletionItem(value: unknown, sanitize: Sanitize): LanguageCompletionItem | null {
  if (!isRecord(value) || typeof value.label !== 'string') return null
  const label = value.label.slice(0, LANGUAGE_LIMITS.textChars)
  // Snippets are not part of the contract: without the syntax only the name is safe to insert.
  const isSnippet = value.insertTextFormat === 2
  const edit = isRecord(value.textEdit) ? value.textEdit : null
  const newText = edit?.newText ?? value.insertText
  const insertText = !isSnippet && typeof newText === 'string' ? newText : label
  if (insertText.length > LANGUAGE_LIMITS.textChars) return null
  const kind = typeof value.kind === 'number' ? COMPLETION_KINDS[value.kind] : undefined
  return {
    label,
    kind: kind ?? 'text',
    detail: typeof value.detail === 'string' ? sanitize(value.detail) : null,
    insertText,
    range: edit ? toRange(edit.range ?? edit.replace) : null,
    sortText: typeof value.sortText === 'string' ? value.sortText : null,
    filterText: typeof value.filterText === 'string' ? value.filterText : null,
  }
}

/**
 * `prefix` is the word left of the cursor. It narrows an oversized list before the cut, so that
 * what the user is typing is not lost; `isIncomplete` then makes the editor ask again.
 */
export function translateCompletion(
  value: unknown,
  prefix: string,
  sanitize: Sanitize,
): LanguageCompletionList {
  let raw = asArray(isRecord(value) ? value.items : value)
  let isIncomplete = isRecord(value) && value.isIncomplete === true
  const limit = LANGUAGE_LIMITS.completionItems
  if (raw.length > limit) {
    isIncomplete = true
    const wanted = prefix.toLowerCase()
    const sortKey = (item: unknown): string => {
      if (!isRecord(item)) return ''
      if (typeof item.sortText === 'string') return item.sortText
      return typeof item.label === 'string' ? item.label : ''
    }
    raw = raw
      .filter((item) => {
        if (!isRecord(item) || typeof item.label !== 'string') return false
        const text = typeof item.filterText === 'string' ? item.filterText : item.label
        return isSubsequence(wanted, text.toLowerCase())
      })
      .sort((first, second) => {
        const a = sortKey(first)
        const b = sortKey(second)
        return a < b ? -1 : a > b ? 1 : 0
      })
      .slice(0, limit)
  }
  const items: LanguageCompletionItem[] = []
  for (const entry of raw) {
    const item = toCompletionItem(entry, sanitize)
    if (item) items.push(item)
  }
  return { items, isIncomplete }
}

export interface ServerLocation {
  readonly uri: string
  readonly range: TextRange
}

/** `Location`, `LocationLink` or a list of them. */
export function translateLocations(value: unknown): ServerLocation[] {
  const list = Array.isArray(value) ? value : value === null ? [] : [value]
  const result: ServerLocation[] = []
  for (const item of list) {
    if (!isRecord(item)) continue
    const uri = item.targetUri ?? item.uri
    const range = toRange(item.targetSelectionRange ?? item.range)
    if (typeof uri === 'string' && range) result.push({ uri, range })
  }
  return result
}

export function translateEdits(value: unknown): LanguageTextEdit[] {
  const result: LanguageTextEdit[] = []
  for (const item of asArray(value)) {
    if (!isRecord(item) || typeof item.newText !== 'string') continue
    const range = toRange(item.range)
    if (range) result.push({ range, newText: item.newText.replace(/\r/g, '') })
  }
  return result
}
