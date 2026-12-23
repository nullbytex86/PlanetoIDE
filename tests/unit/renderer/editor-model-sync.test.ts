import type { EditorDocument } from '@shared/types'
import { describe, expect, it } from 'vitest'
import {
  modelKey,
  syncAction,
  textReplacement,
} from '../../../src/renderer/features/editor/modelSync'

const document: EditorDocument = {
  path: 'main.js',
  name: 'main.js',
  languageId: 'javascript',
  content: 'one',
  isDirty: false,
  isReadOnly: false,
  source: 'demo',
}

describe('modelKey', () => {
  it('separates the same path in different projects', () => {
    expect(modelKey('a', 'main.js')).not.toBe(modelKey('b', 'main.js'))
  })
})

describe('syncAction', () => {
  it('disposes a model whose document is gone', () => {
    expect(syncAction(document, undefined, false)).toBe('dispose')
  })

  it('leaves unchanged documents alone', () => {
    expect(syncAction(document, document, false)).toBe('skip')
  })

  it('does not write back what the model itself reported', () => {
    expect(syncAction(document, { ...document, content: 'two' }, true)).toBe('adopt')
    expect(syncAction(document, { ...document, isDirty: true }, false)).toBe('adopt')
  })

  it('applies content changed elsewhere', () => {
    expect(syncAction(document, { ...document, content: 'two' }, false)).toBe('apply')
  })
})

describe('textReplacement', () => {
  const apply = (previous: string, next: string) => {
    const change = textReplacement(previous, next)
    return change
      ? previous.slice(0, change.start) + change.text + previous.slice(change.end)
      : previous
  }

  it('returns nothing for equal text', () => {
    expect(textReplacement('abc', 'abc')).toBeNull()
  })

  it('replaces only the differing part', () => {
    expect(textReplacement('a\nb\nc', 'a\nX\nc')).toEqual({ start: 2, end: 3, text: 'X' })
  })

  it('reconstructs the new text for insertions, deletions and repeats', () => {
    const cases = [
      ['', 'abc'],
      ['abc', ''],
      ['aaaa', 'aa'],
      ['aa', 'aaaa'],
      ['abcabc', 'abc'],
    ] as const
    for (const [previous, next] of cases) expect(apply(previous, next)).toBe(next)
  })

  it('never splits a surrogate pair', () => {
    // Two emoji that share the high surrogate, then two that share the low one.
    expect(textReplacement('\ud83d\ude00', '\ud83d\ude01')).toEqual({
      start: 0,
      end: 2,
      text: '\ud83d\ude01',
    })
    expect(textReplacement('x\ud83c\ude00', 'x\ud83d\ude00')).toEqual({
      start: 1,
      end: 3,
      text: '\ud83d\ude00',
    })
  })
})
