import { DISCORD_LANGUAGES } from '@shared/discord'
import { DEFAULT_SETTINGS } from '@shared/types'
import { describe, expect, it } from 'vitest'
import {
  AI_MS,
  CODING_MS,
  derivePresence,
  discordLanguage,
  type PresenceInput,
} from '@/features/discord/presence'
import { parseSettings } from '@/state/settingsStore'

const NOW = 10_000_000
const EVERYTHING = {
  ...DEFAULT_SETTINGS.discord,
  enabled: true,
  shareProject: true,
  shareFile: true,
  shareRepository: true,
}
const INPUT: PresenceInput = {
  settings: EVERYTHING,
  project: { id: 'ws', name: 'orbit', isLive: true },
  fileName: 'App.tsx',
  aiModel: 'Claude Opus',
  aiRunning: false,
  debugVisible: false,
  editedAt: null,
  aiEndedAt: null,
  now: NOW,
}

describe('Discord presence', () => {
  it('is off by default', () => {
    expect(derivePresence({ ...INPUT, settings: DEFAULT_SETTINGS.discord })).toBeNull()
  })

  it('does not name the project or the file until each is turned on', () => {
    const settings = { ...DEFAULT_SETTINGS.discord, enabled: true }
    expect(derivePresence({ ...INPUT, settings })).toMatchObject({
      workspaceId: null,
      project: null,
      file: null,
      language: 'react',
      showRepository: false,
    })
  })

  it('carries everything that is allowed', () => {
    expect(derivePresence(INPUT)).toEqual({
      workspaceId: 'ws',
      project: 'orbit',
      file: 'App.tsx',
      language: 'react',
      activity: 'browsing',
      aiModel: 'Claude Opus',
      showElapsed: true,
      showRepository: true,
    })
  })

  it.each([
    ['shareProject', 'project', null],
    ['shareFile', 'file', null],
    ['showLanguage', 'language', null],
    ['showActivity', 'activity', null],
    ['showAiModel', 'aiModel', null],
    ['showElapsed', 'showElapsed', false],
    ['shareRepository', 'workspaceId', null],
  ] as const)('%s removes the data', (option, field, expected) => {
    const settings = { ...INPUT.settings, [option]: false }
    const presence = derivePresence({ ...INPUT, settings })
    expect(presence?.[field]).toBe(expected)
  })

  it('never sends the id of the demo project', () => {
    const project = { id: 'demo', name: 'Demo', isLive: false }
    expect(derivePresence({ ...INPUT, project })?.workspaceId).toBeNull()
  })

  it.each<[Partial<PresenceInput>, string]>([
    [{}, 'browsing'],
    [{ editedAt: NOW - 1 }, 'coding'],
    [{ editedAt: NOW - CODING_MS }, 'browsing'],
    [{ aiRunning: true, debugVisible: true }, 'ai'],
    [{ debugVisible: true, editedAt: NOW - 1 }, 'debugging'],
    [{ aiEndedAt: NOW - 1 }, 'ai'],
    [{ aiEndedAt: NOW - AI_MS }, 'browsing'],
    [{ aiEndedAt: NOW - 5, editedAt: NOW - 1 }, 'coding'],
  ])('derives the activity from %j', (change, expected) => {
    expect(derivePresence({ ...INPUT, ...change })?.activity).toBe(expected)
  })

  it('recognizes languages by name and extension', () => {
    expect(discordLanguage('main.TS')).toBe('typescript')
    expect(discordLanguage('Dockerfile')).toBe('docker')
    expect(discordLanguage('docker-compose.yml')).toBe('docker')
    expect(discordLanguage('LICENSE')).toBeNull()
    expect(discordLanguage('photo.png')).toBeNull()
    expect(Object.keys(DISCORD_LANGUAGES)).toContain(discordLanguage('a.zig'))
  })
})

describe('Discord settings', () => {
  it('falls back to defaults for missing and invalid values', () => {
    expect(parseSettings(JSON.stringify({ version: 2 })).discord).toEqual(DEFAULT_SETTINGS.discord)
    const { discord } = parseSettings(
      JSON.stringify({ version: 2, discord: { enabled: 'yes', shareFile: true } }),
    )
    expect(discord).toEqual({ ...DEFAULT_SETTINGS.discord, shareFile: true })
  })

  it('does not take name sharing over from settings saved by 0.1.0', () => {
    const saved = { enabled: true, showProject: true, showFile: true, showRepository: true }
    const { discord } = parseSettings(JSON.stringify({ version: 2, discord: saved }))
    expect(discord).toEqual({ ...DEFAULT_SETTINGS.discord, enabled: true })
  })
})
