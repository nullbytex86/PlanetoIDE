import { CLEAR_SEQUENCE } from '../../mocks/terminal'

export const SCROLLBACK_LIMIT = 500

export interface OutputLine {
  readonly id: number
  readonly text: string
}

export interface OutputBuffer {
  readonly lines: readonly OutputLine[]
  readonly nextId: number
}

export const EMPTY_BUFFER: OutputBuffer = { lines: [], nextId: 0 }

/**
 * Appends newline-terminated output and keeps the newest `SCROLLBACK_LIMIT` lines. This is not an
 * ANSI interpreter (xterm.js does that in PHASE 4): only the clear sequence is understood.
 */
export function appendOutput(buffer: OutputBuffer, data: string): OutputBuffer {
  const cleared = data.lastIndexOf(CLEAR_SEQUENCE)
  const kept = cleared === -1 ? buffer.lines : []
  const text = cleared === -1 ? data : data.slice(cleared + CLEAR_SEQUENCE.length)
  const added = text.split(/\r?\n/)
  if (added.at(-1) === '') added.pop()

  const lines = [
    ...kept,
    ...added.map((line, index) => ({ id: buffer.nextId + index, text: line })),
  ]
  return { lines: lines.slice(-SCROLLBACK_LIMIT), nextId: buffer.nextId + added.length }
}
