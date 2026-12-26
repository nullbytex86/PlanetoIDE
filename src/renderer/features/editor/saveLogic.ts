/** Pure rules behind saving, conflicts and their messages. No React, Monaco or store access. */
import type { EditorDocument, OperationResult } from '@shared/types'
import type { SaveStatus } from '../../state/workspaceStore'
import { tr } from '../../i18n/tr'
import { hasPrimaryModifier } from '../../platform'

export type SaveShortcut = 'save' | 'save-all'

interface ShortcutEvent {
  readonly code: string
  readonly ctrlKey: boolean
  readonly shiftKey: boolean
  readonly altKey: boolean
  readonly metaKey: boolean
  getModifierState(key: string): boolean
}

/** Ctrl+S and Ctrl+Shift+S, with Cmd on macOS. Alt is refused: AltGr+S types a letter on several layouts. */
export function saveShortcut(event: ShortcutEvent): SaveShortcut | null {
  if (event.code !== 'KeyS' || !hasPrimaryModifier(event) || event.altKey) return null
  if (event.getModifierState('AltGraph')) return null
  return event.shiftKey ? 'save-all' : 'save'
}

/** The file was changed or deleted outside the IDE since it was last read or saved. */
export const hasExternalChange = ({ disk }: EditorDocument): boolean =>
  disk !== undefined && disk.diskVersion !== disk.baseVersion

export const needsConflictBar = (document: EditorDocument): boolean =>
  document.isDirty && hasExternalChange(document)

/**
 * What closing a tab has to do first. A deleted file gets its own question: a plain save would
 * only report a conflict.
 */
export function closeAction(document: EditorDocument): 'close' | 'ask-unsaved' | 'ask-deleted' {
  if (!document.isDirty) return 'close'
  return document.disk?.diskVersion === null ? 'ask-deleted' : 'ask-unsaved'
}

/** Nothing may be typed while another folder is being opened: it would be lost with this one. */
export function isEditorReadOnly(state: {
  readonly isSwitching: boolean
  readonly activeDocumentPath: string | null
  readonly openDocuments: readonly EditorDocument[]
}): boolean {
  if (state.isSwitching) return true
  const active = state.openDocuments.find((document) => document.path === state.activeDocumentPath)
  return active?.isReadOnly ?? false
}

export function mixedEolNotice({ disk, isReadOnly }: EditorDocument): string | null {
  if (!disk?.hasMixedEol || isReadOnly) return null
  return tr(
    'This file mixes line endings. Saving converts all of them to {0}.',
    disk.eol.toUpperCase(),
  )
}

export type SaveOutcome =
  | { readonly kind: 'saved' }
  | { readonly kind: 'conflict' }
  | { readonly kind: 'failed'; readonly message: string }
  /** Cancelled, or the folder is no longer open: nothing to tell the user. */
  | { readonly kind: 'ignored' }

export function saveOutcome(fileName: string, result: OperationResult<SaveStatus>): SaveOutcome {
  if (result.ok) return { kind: result.value === 'saved' ? 'saved' : 'conflict' }
  const { code, message } = result.error
  if (code === 'CANCELLED' || code === 'STALE_WORKSPACE') return { kind: 'ignored' }
  return { kind: 'failed', message: tr('Could not save {0}. {1}', fileName, message) }
}

export const saveAllFailure = (unsaved: readonly string[]): string =>
  unsaved.length === 1
    ? tr('1 file was not saved: {0}', unsaved.join(', '))
    : tr('{0} files were not saved: {1}', unsaved.length, unsaved.join(', '))
