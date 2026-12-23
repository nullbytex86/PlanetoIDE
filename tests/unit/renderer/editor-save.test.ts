import type { DocumentDiskState, EditorDocument } from '@shared/types'
import { describe, expect, it } from 'vitest'
import {
  closeAction,
  hasExternalChange,
  isEditorReadOnly,
  mixedEolNotice,
  needsConflictBar,
  saveAllFailure,
  saveOutcome,
  saveShortcut,
} from '../../../src/renderer/features/editor/saveLogic'

const disk: DocumentDiskState = {
  baseVersion: 'a',
  diskVersion: 'a',
  eol: 'crlf',
  hasBom: false,
  hasMixedEol: false,
}

const document = (change: Partial<EditorDocument> = {}): EditorDocument => ({
  path: 'main.js',
  name: 'main.js',
  languageId: 'javascript',
  content: '',
  isDirty: false,
  isReadOnly: false,
  source: 'live',
  disk,
  ...change,
})

const key = (code: string, modifiers: readonly string[]) => ({
  code,
  ctrlKey: modifiers.includes('Control'),
  shiftKey: modifiers.includes('Shift'),
  altKey: modifiers.includes('Alt'),
  metaKey: modifiers.includes('Meta'),
  getModifierState: (name: string) => modifiers.includes(name),
})

describe('saveShortcut', () => {
  it('recognises save and save all', () => {
    expect(saveShortcut(key('KeyS', ['Control']))).toBe('save')
    expect(saveShortcut(key('KeyS', ['Control', 'Shift']))).toBe('save-all')
  })

  it('ignores AltGr, Alt, Meta, other keys and plain S', () => {
    expect(saveShortcut(key('KeyS', ['Control', 'Alt']))).toBeNull()
    expect(saveShortcut(key('KeyS', ['Control', 'AltGraph']))).toBeNull()
    expect(saveShortcut(key('KeyS', ['Control', 'Meta']))).toBeNull()
    expect(saveShortcut(key('KeyD', ['Control']))).toBeNull()
    expect(saveShortcut(key('KeyS', []))).toBeNull()
  })
})

describe('disk state', () => {
  it('detects changed and deleted files', () => {
    expect(hasExternalChange(document())).toBe(false)
    expect(hasExternalChange(document({ disk: { ...disk, diskVersion: 'b' } }))).toBe(true)
    expect(hasExternalChange(document({ disk: { ...disk, diskVersion: null } }))).toBe(true)
    expect(hasExternalChange({ ...document(), source: 'demo', disk: undefined })).toBe(false)
  })

  it('shows the conflict bar only for dirty documents', () => {
    const changed = { ...disk, diskVersion: 'b' }
    expect(needsConflictBar(document({ disk: changed }))).toBe(false)
    expect(needsConflictBar(document({ disk: changed, isDirty: true }))).toBe(true)
  })

  it('names the line ending a mixed file will be converted to', () => {
    const mixed = { ...disk, hasMixedEol: true }
    expect(mixedEolNotice(document())).toBeNull()
    expect(mixedEolNotice(document({ disk: mixed }))).toContain('CRLF')
    expect(mixedEolNotice(document({ disk: mixed, isReadOnly: true }))).toBeNull()
  })
})

describe('closeAction', () => {
  const deleted = { ...disk, diskVersion: null }

  it('closes clean documents directly, also when the file is gone', () => {
    expect(closeAction(document())).toBe('close')
    expect(closeAction(document({ disk: deleted }))).toBe('close')
  })

  it('asks before discarding edits, with the deleted-file question for a deleted file', () => {
    expect(closeAction(document({ isDirty: true }))).toBe('ask-unsaved')
    expect(closeAction(document({ isDirty: true, disk: deleted }))).toBe('ask-deleted')
    expect(closeAction(document({ isDirty: true, source: 'demo', disk: undefined }))).toBe(
      'ask-unsaved',
    )
  })
})

describe('isEditorReadOnly', () => {
  const state = (isSwitching: boolean, change: Partial<EditorDocument> = {}) => ({
    isSwitching,
    activeDocumentPath: 'main.js',
    openDocuments: [document(change)],
  })

  it('locks every document while another folder is opened, then restores it', () => {
    expect(isEditorReadOnly(state(true))).toBe(true)
    expect(isEditorReadOnly(state(false))).toBe(false)
    expect(isEditorReadOnly(state(false, { isReadOnly: true }))).toBe(true)
  })

  it('leaves a demo document editable', () => {
    expect(isEditorReadOnly(state(false, { source: 'demo', disk: undefined }))).toBe(false)
  })
})

describe('saveOutcome', () => {
  const failure = (code: 'NOT_AVAILABLE' | 'STALE_WORKSPACE' | 'CANCELLED') =>
    saveOutcome('main.js', { ok: false, error: { code, message: 'Reason.' } })

  it('does not mistake a conflict for success', () => {
    expect(saveOutcome('main.js', { ok: true, value: 'conflict' })).toEqual({ kind: 'conflict' })
    expect(saveOutcome('main.js', { ok: true, value: 'saved' })).toEqual({ kind: 'saved' })
  })

  it('explains failures and stays silent for stale or cancelled saves', () => {
    expect(failure('NOT_AVAILABLE')).toEqual({
      kind: 'failed',
      message: 'Could not save main.js. Reason.',
    })
    expect(failure('STALE_WORKSPACE')).toEqual({ kind: 'ignored' })
    expect(failure('CANCELLED')).toEqual({ kind: 'ignored' })
  })

  it('lists the files that save all left unsaved', () => {
    expect(saveAllFailure(['a.js'])).toBe('1 file was not saved: a.js')
    expect(saveAllFailure(['a.js', 'b/c.js'])).toBe('2 files were not saved: a.js, b/c.js')
  })
})
