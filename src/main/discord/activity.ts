/** Builds the Discord activity from the validated presence. Pure module. */
import { DISCORD_LANGUAGES, type DiscordPresence } from '@shared/discord'
import type { DiscordActivity } from './client'

/** Discord rejects texts shorter than 2 or longer than 128 characters. */
const MAX_TEXT = 128

function fit(text: string): string {
  const characters = Array.from(text.replace(/\s+/g, ' ').trim())
  const cut =
    characters.length > MAX_TEXT
      ? `${characters.slice(0, MAX_TEXT - 1).join('')}…`
      : characters.join('')
  return cut.length < 2 ? cut.padEnd(2, '\u200b') : cut
}

function detailsOf({ activity, file, project }: DiscordPresence): string | null {
  switch (activity) {
    case 'coding':
      return file ? `Editing ${file}` : 'Coding'
    case 'debugging':
      return file ? `Debugging ${file}` : 'Debugging'
    case 'ai':
      return file ? `Using AI in ${file}` : 'Using AI'
    case 'browsing':
      if (file) return `Viewing ${file}`
      return project ? 'Browsing the project' : 'Browsing'
    case null:
      return file
  }
}

export function buildActivity(
  presence: DiscordPresence,
  startedAt: number,
  repositoryUrl: string | null,
): DiscordActivity {
  const details = detailsOf(presence)
  const state = [
    presence.project && `Project: ${presence.project}`,
    presence.aiModel && `AI: ${presence.aiModel}`,
  ]
    .filter(Boolean)
    .join(' · ')
  const { language } = presence

  return {
    type: 0,
    ...(details && { details: fit(details) }),
    ...(state && { state: fit(state) }),
    ...(presence.showElapsed && { timestamps: { start: Math.floor(startedAt / 1000) } }),
    assets: {
      large_image: 'planeto',
      large_text: 'PlanetoIDE',
      ...(language && {
        small_image: `lang_${language}`,
        small_text: fit(DISCORD_LANGUAGES[language]),
      }),
    },
    ...(presence.showRepository &&
      repositoryUrl && { buttons: [{ label: 'View Repository', url: repositoryUrl }] }),
  }
}
