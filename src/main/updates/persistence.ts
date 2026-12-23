/** What the updater remembers between launches. Pure module (no electron). */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import {
  DEFAULT_UPDATE_PREFERENCES,
  type UpdateHistoryEntry,
  type UpdatePreferences,
  type WhatsNew,
} from '@shared/updates'

export const HISTORY_LIMIT = 20

export interface PersistedUpdates {
  readonly preferences: UpdatePreferences
  readonly lastCheckedAt: string | null
  readonly history: readonly UpdateHistoryEntry[]
  readonly lastRunVersion: string | null
  /** Notes of the downloaded release, shown after it has been installed. */
  readonly notes: WhatsNew | null
  /** A version that was rolled back: not downloaded or installed automatically again. */
  readonly skippedVersion: string | null
  /** "What's new" not yet dismissed. */
  readonly pendingWhatsNew: WhatsNew | null
}

const EMPTY: PersistedUpdates = {
  preferences: DEFAULT_UPDATE_PREFERENCES,
  lastCheckedAt: null,
  history: [],
  lastRunVersion: null,
  notes: null,
  skippedVersion: null,
  pendingWhatsNew: null,
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null)

export function isPreferencesPatch(value: unknown): value is Partial<UpdatePreferences> {
  if (!isRecord(value)) return false
  return Object.entries(value).every(([key, entry]) => {
    if (key === 'channel') return entry === 'stable' || entry === 'beta'
    const isToggle = key === 'autoCheck' || key === 'autoDownload' || key === 'installOnQuit'
    return isToggle && typeof entry === 'boolean'
  })
}

function whatsNew(value: unknown): WhatsNew | null {
  return isRecord(value) && typeof value['version'] === 'string' && Array.isArray(value['notes'])
    ? (value as unknown as WhatsNew)
    : null
}

export function writeJsonFile(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(`${path}.tmp`, JSON.stringify(value, null, 2), 'utf8')
  renameSync(`${path}.tmp`, path)
}

export function readJsonFile(path: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(readFileSync(path, 'utf8'))
    return isRecord(value) ? value : null
  } catch {
    return null
  }
}

/** Synchronous on purpose: it is also written while the app is quitting. */
export function createUpdateStore(path: string) {
  return {
    read(): PersistedUpdates {
      const raw = readJsonFile(path)
      if (raw === null) return EMPTY
      const preferences = raw['preferences']
      return {
        preferences: isPreferencesPatch(preferences)
          ? { ...DEFAULT_UPDATE_PREFERENCES, ...preferences }
          : DEFAULT_UPDATE_PREFERENCES,
        lastCheckedAt: text(raw['lastCheckedAt']),
        history: Array.isArray(raw['history']) ? (raw['history'] as UpdateHistoryEntry[]) : [],
        lastRunVersion: text(raw['lastRunVersion']),
        notes: whatsNew(raw['notes']),
        skippedVersion: text(raw['skippedVersion']),
        pendingWhatsNew: whatsNew(raw['pendingWhatsNew']),
      }
    },
    write(value: PersistedUpdates): void {
      try {
        writeJsonFile(path, value)
      } catch (error) {
        console.error('The update settings could not be saved', error)
      }
    },
  }
}

export type UpdateStore = ReturnType<typeof createUpdateStore>
