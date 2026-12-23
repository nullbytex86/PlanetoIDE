/**
 * What Discord may show, derived from the IDE state and the privacy settings. A hidden item is
 * dropped here, so it never reaches the main process. Pure module.
 */
import {
  DISCORD_TEXT_LIMIT,
  type DiscordActivityKind,
  type DiscordLanguage,
  type DiscordPresence,
} from '@shared/discord'
import type { AppSettings } from '@shared/types'

/** Typing counts as coding for this long. */
export const CODING_MS = 2 * 60_000
/** An answer is read for a while after the model finished. */
export const AI_MS = 60_000

const EXTENSIONS: Readonly<Record<DiscordLanguage, string>> = {
  typescript: 'ts mts cts',
  javascript: 'js mjs cjs',
  react: 'tsx jsx',
  html: 'html htm xhtml',
  css: 'css',
  sass: 'scss sass',
  less: 'less',
  json: 'json jsonc json5 webmanifest',
  markdown: 'md markdown mdx',
  python: 'py pyw pyi ipynb',
  java: 'java',
  kotlin: 'kt kts',
  c: 'c h',
  cpp: 'cpp cc cxx hpp hh hxx ino',
  csharp: 'cs csx csproj',
  fsharp: 'fs fsx fsi',
  go: 'go',
  rust: 'rs',
  php: 'php phtml',
  ruby: 'rb erb gemspec',
  swift: 'swift',
  dart: 'dart',
  lua: 'lua luau',
  bash: 'sh bash zsh',
  powershell: 'ps1 psm1 psd1',
  yaml: 'yml yaml',
  xml: 'xml xaml xsd xsl',
  sql: 'sql',
  docker: 'dockerfile',
  vue: 'vue',
  svelte: 'svelte',
  r: 'r rmd',
  scala: 'scala sbt sc',
  haskell: 'hs lhs',
  elixir: 'ex exs',
  zig: 'zig',
}

const BY_EXTENSION: ReadonlyMap<string, DiscordLanguage> = new Map(
  (Object.keys(EXTENSIONS) as DiscordLanguage[]).flatMap((language) =>
    EXTENSIONS[language].split(' ').map((extension) => [extension, language] as const),
  ),
)

const BY_NAME: ReadonlyMap<string, DiscordLanguage> = new Map([
  ['dockerfile', 'docker'],
  ['compose.yaml', 'docker'],
  ['compose.yml', 'docker'],
  ['docker-compose.yaml', 'docker'],
  ['docker-compose.yml', 'docker'],
  ['gemfile', 'ruby'],
  ['rakefile', 'ruby'],
])

export function discordLanguage(fileName: string): DiscordLanguage | null {
  const name = fileName.toLowerCase()
  const dot = name.lastIndexOf('.')
  return BY_NAME.get(name) ?? (dot < 0 ? null : (BY_EXTENSION.get(name.slice(dot + 1)) ?? null))
}

export interface PresenceInput {
  readonly settings: AppSettings['discord']
  readonly project: { readonly id: string; readonly name: string; readonly isLive: boolean } | null
  /** Name of the active document, without its folder. */
  readonly fileName: string | null
  readonly aiModel: string | null
  readonly aiRunning: boolean
  /** The Debug view or the Debug Console is on screen. */
  readonly debugVisible: boolean
  /** Timestamps in ms; `null`: not in this session. */
  readonly editedAt: number | null
  readonly aiEndedAt: number | null
  readonly now: number
}

function activityOf(input: PresenceInput): DiscordActivityKind {
  const { now, editedAt, aiEndedAt } = input
  if (input.aiRunning) return 'ai'
  if (input.debugVisible) return 'debugging'
  const isEditing = editedAt !== null && now - editedAt < CODING_MS
  const isReadingAnswer = aiEndedAt !== null && now - aiEndedAt < AI_MS
  if (isReadingAnswer && (!isEditing || aiEndedAt > editedAt)) return 'ai'
  return isEditing ? 'coding' : 'browsing'
}

const text = (value: string | null | undefined): string | null =>
  value?.trim().slice(0, DISCORD_TEXT_LIMIT) || null

export function derivePresence(input: PresenceInput): DiscordPresence | null {
  const { settings, project, fileName } = input
  if (!settings.enabled) return null
  return {
    workspaceId: settings.shareRepository && project?.isLive ? project.id : null,
    project: settings.shareProject ? text(project?.name) : null,
    file: settings.shareFile ? text(fileName) : null,
    language: settings.showLanguage && fileName !== null ? discordLanguage(fileName) : null,
    activity: settings.showActivity ? activityOf(input) : null,
    aiModel: settings.showAiModel ? text(input.aiModel) : null,
    showElapsed: settings.showElapsed,
    showRepository: settings.shareRepository,
  }
}
