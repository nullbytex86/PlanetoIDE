/**
 * Holds back Monaco's TypeScript worker (about 100 MB) until something can use its answers: at
 * once for a folder that is not trusted, on the first use of an editor without a live folder, and
 * never while the language server answers. Monaco queues its requests until the worker arrives.
 * No Monaco import here.
 */
import type { BuiltInMode } from './liveLanguage/builtInGate'

const EDITOR_USE = ['keydown', 'pointerdown', 'pointermove', 'focusin'] as const

export interface TsWorkerGateOptions {
  readonly mode: () => BuiltInMode
  readonly onModeChange: (listener: () => void) => void
  /** Receives the events of every editor on the page. */
  readonly target: EventTarget
  readonly isEditorEvent: (event: Event) => boolean
}

export function createTsWorkerGate(options: TsWorkerGateOptions) {
  const { mode, onModeChange, target, isEditorEvent } = options
  let isUsed = false
  let waiting: (() => void)[] = []

  const isNeeded = (): boolean => mode() === 'syntax' || (mode() === 'on' && isUsed)
  const release = (): void => {
    if (!isNeeded()) return
    const released = waiting
    waiting = []
    released.forEach((start) => start())
  }
  const onUse = (event: Event): void => {
    if (!isEditorEvent(event)) return
    isUsed = true
    for (const name of EDITOR_USE) target.removeEventListener(name, onUse, true)
    release()
  }
  for (const name of EDITOR_USE) target.addEventListener(name, onUse, true)
  onModeChange(release)

  return <T>(create: () => T): T | Promise<T> => {
    if (isNeeded()) return create()
    return new Promise<T>((resolve) => waiting.push(() => resolve(create())))
  }
}
