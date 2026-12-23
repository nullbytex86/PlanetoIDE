import { describe, expect, it } from 'vitest'
import { planPaste } from '../../../src/renderer/features/terminal/paste'

describe('planPaste', () => {
  it('lets one plain line through, tabs included', () => {
    expect(planPaste('git\tstatus zażółć \u{1F600}')).toEqual({
      text: 'git\tstatus zażółć \u{1F600}',
      lines: 1,
      removedControls: false,
      needsConfirmation: false,
    })
  })

  it('confirms every kind of line break', () => {
    for (const text of ['a\nb', 'a\rb', 'a\r\nb', 'a\n']) {
      expect(planPaste(text)).toMatchObject({ text, lines: 2, needsConfirmation: true })
    }
  })

  it('removes control characters and confirms', () => {
    expect(planPaste('a\u001b[201~b\u0003\u007f\u009bc\u0000')).toEqual({
      text: 'a[201~bc',
      lines: 1,
      removedControls: true,
      needsConfirmation: true,
    })
  })
})
