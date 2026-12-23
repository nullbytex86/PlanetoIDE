/**
 * Discord Rich Presence contract. The renderer sends only what the user agreed to show; main
 * validates it, adds the session start and the public repository link, and talks to Discord.
 */
import type { OperationResult, Unsubscribe } from './types'

/** Keys of the language icons uploaded as art assets of the Discord application. */
export const DISCORD_LANGUAGES = {
  typescript: 'TypeScript',
  javascript: 'JavaScript',
  react: 'React',
  html: 'HTML',
  css: 'CSS',
  sass: 'Sass',
  less: 'Less',
  json: 'JSON',
  markdown: 'Markdown',
  python: 'Python',
  java: 'Java',
  kotlin: 'Kotlin',
  c: 'C',
  cpp: 'C++',
  csharp: 'C#',
  fsharp: 'F#',
  go: 'Go',
  rust: 'Rust',
  php: 'PHP',
  ruby: 'Ruby',
  swift: 'Swift',
  dart: 'Dart',
  lua: 'Lua',
  bash: 'Shell',
  powershell: 'PowerShell',
  yaml: 'YAML',
  xml: 'XML',
  sql: 'SQL',
  docker: 'Docker',
  vue: 'Vue',
  svelte: 'Svelte',
  r: 'R',
  scala: 'Scala',
  haskell: 'Haskell',
  elixir: 'Elixir',
  zig: 'Zig',
} as const

export type DiscordLanguage = keyof typeof DISCORD_LANGUAGES

export const DISCORD_ACTIVITIES = ['coding', 'debugging', 'browsing', 'ai'] as const
export type DiscordActivityKind = (typeof DISCORD_ACTIVITIES)[number]

export const DISCORD_TEXT_LIMIT = 256

/** A field the user hides is `null` (or `false`) here: it never leaves the renderer. */
export interface DiscordPresence {
  /** Used only to look up the repository; never sent to Discord. */
  readonly workspaceId: string | null
  readonly project: string | null
  readonly file: string | null
  readonly language: DiscordLanguage | null
  readonly activity: DiscordActivityKind | null
  readonly aiModel: string | null
  readonly showElapsed: boolean
  readonly showRepository: boolean
}

export type DiscordStatus =
  | 'disabled'
  /** Discord is not running; tried again periodically. */
  | 'waiting'
  | 'connected'
  /** Discord answered but refused the application or the activity. */
  | 'rejected'

export const DISCORD_STATUSES: readonly DiscordStatus[] = [
  'disabled',
  'waiting',
  'connected',
  'rejected',
]

export const DISCORD_INVOKE = {
  update: 'discord:update',
  getStatus: 'discord:get-status',
} as const

export const DISCORD_EVENT = {
  statusChanged: 'discord:status-changed',
} as const

export interface DiscordInvokeMap {
  /** `null` turns the integration off and clears the activity. */
  [DISCORD_INVOKE.update]: { args: [presence: DiscordPresence | null]; result: OperationResult }
  [DISCORD_INVOKE.getStatus]: { args: []; result: OperationResult<DiscordStatus> }
}

export interface DiscordEventMap {
  [DISCORD_EVENT.statusChanged]: { args: [status: DiscordStatus] }
}

export const DISCORD_INVOKE_ALLOWLIST: readonly (keyof DiscordInvokeMap)[] =
  Object.values(DISCORD_INVOKE)

export const DISCORD_EVENT_ALLOWLIST: readonly (keyof DiscordEventMap)[] =
  Object.values(DISCORD_EVENT)

export interface PlanetoDiscordApi {
  update(presence: DiscordPresence | null): Promise<OperationResult>
  getStatus(): Promise<OperationResult<DiscordStatus>>
  onStatusChanged(listener: (status: DiscordStatus) => void): Unsubscribe
}
