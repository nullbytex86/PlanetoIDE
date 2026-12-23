/** Keeps the window open while there are unsaved files. Pure module (no electron). */
import type { UnsavedChoice } from '@shared/types'

export const SAVE_ALL_TIMEOUT_MS = 15_000

export interface CloseGuardPorts {
  /** The native question; without `canSave` only "Don't Save" and "Cancel" are offered. */
  askUnsaved(count: number, canSave: boolean): Promise<UnsavedChoice>
  /** Asks the renderer to save everything and answer with `finishClose`. */
  requestSaveAll(requestId: number): void
  /** Closes the window; `handleClose` lets this one through. */
  closeWindow(): void
  /** The window closes and no unsaved work is meant to be kept. */
  closingCleanly?(): void
  /** A close that was asked for will not happen: cancelled, or the files were not saved. */
  closeAbandoned?(): void
}

export interface CloseGuard {
  setUnsavedCount(count: number): void
  /** For the window's `close` event: `true` means it has to be prevented. */
  handleClose(): boolean
  /** `false` when there is no such pending request. */
  finishClose(requestId: number, allSaved: boolean): boolean
  /** One question at a time: `null` while another one is on screen. */
  confirm(count: number, canSave: boolean): Promise<UnsavedChoice | null>
  /** The document that reported the count is gone, or there is a new window. */
  reset(): void
}

export function createCloseGuard(
  ports: CloseGuardPorts,
  timeoutMs: number = SAVE_ALL_TIMEOUT_MS,
): CloseGuard {
  let unsaved = 0
  let asking = false
  /** This document had unsaved files at some point, so there may be something to clean up. */
  let hadUnsaved = false
  let bypass = false
  let lastRequestId = 0
  let pending: { readonly id: number; readonly timer: ReturnType<typeof setTimeout> } | null = null
  /** Changes on `reset`, so that an answer to a question asked before it is ignored. */
  let generation = 0

  const clearPending = (): void => {
    if (pending !== null) clearTimeout(pending.timer)
    pending = null
  }

  const abandon = (): void => {
    clearPending()
    ports.closeAbandoned?.()
  }

  const close = (): void => {
    bypass = true
    ports.closingCleanly?.()
    ports.closeWindow()
  }

  const confirm = async (count: number, canSave: boolean): Promise<UnsavedChoice | null> => {
    if (asking) return null
    asking = true
    try {
      return await ports.askUnsaved(count, canSave)
    } catch {
      return 'cancel'
    } finally {
      asking = false
    }
  }

  const askToClose = async (): Promise<void> => {
    const askedIn = generation
    const choice = await confirm(unsaved, true)
    if (askedIn !== generation) return
    if (choice === 'discard') close()
    else if (choice === 'save') {
      lastRequestId += 1
      // Expired: the window stays, and the next attempt asks again.
      pending = { id: lastRequestId, timer: setTimeout(abandon, timeoutMs) }
      ports.requestSaveAll(lastRequestId)
    } else abandon()
  }

  return {
    setUnsavedCount: (count) => {
      unsaved = count
      hadUnsaved ||= count > 0
    },
    handleClose: () => {
      if (bypass) return false
      if (unsaved === 0) {
        if (hadUnsaved) ports.closingCleanly?.()
        return false
      }
      if (!asking && pending === null) void askToClose()
      return true
    },
    finishClose: (requestId, allSaved) => {
      if (pending?.id !== requestId) return false
      clearPending()
      if (allSaved && unsaved === 0) close()
      else abandon()
      return true
    },
    confirm,
    reset: () => {
      generation += 1
      unsaved = 0
      hadUnsaved = false
      bypass = false
      clearPending()
    },
  }
}
