/**
 * Replaces the IDE's `out` folder in two steps: a copy next to it while the app runs, and two
 * renames when it quits. The previous build stays in `out.backup`. Pure module (no electron).
 */
import { existsSync, renameSync, rmSync } from 'node:fs'
import { cp, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'

/** What the app cannot start without. */
const REQUIRED_FILES = [
  ['main', 'index.js'],
  ['preload', 'index.cjs'],
  ['renderer', 'index.html'],
] as const

const stagedPath = (targetOut: string): string => `${targetOut}.next`
export const backupPath = (targetOut: string): string => `${targetOut}.backup`

async function assertComplete(out: string): Promise<void> {
  for (const parts of REQUIRED_FILES) {
    const info = await stat(join(out, ...parts)).catch(() => null)
    if (!info?.isFile() || info.size === 0) {
      throw new Error(`Build jest niekompletny: brakuje out/${parts.join('/')}.`)
    }
  }
}

/** Does not touch `targetOut`. Leaves nothing behind when it fails. */
export async function stageBuild(sourceOut: string, targetOut: string): Promise<void> {
  const staged = stagedPath(targetOut)
  await rm(staged, { recursive: true, force: true })
  await assertComplete(sourceOut)
  try {
    await cp(sourceOut, staged, { recursive: true })
    await assertComplete(staged)
  } catch (error) {
    await rm(staged, { recursive: true, force: true })
    throw error
  }
}

/** Synchronous, for the `quit` event. On failure the previous build stays in place. */
export function applyStagedBuild(targetOut: string): void {
  const staged = stagedPath(targetOut)
  const backup = backupPath(targetOut)
  if (!existsSync(staged)) throw new Error('Nie ma przygotowanej aktualizacji.')
  rmSync(backup, { recursive: true, force: true })
  renameSync(targetOut, backup)
  try {
    renameSync(staged, targetOut)
  } catch (error) {
    renameSync(backup, targetOut)
    throw error
  }
}
