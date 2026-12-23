/** Runs asynchronous tasks one at a time, in call order. Pure module (no electron). */
export type SerialQueue = <T>(task: () => Promise<T>) => Promise<T>

export function createSerialQueue(): SerialQueue {
  let tail: Promise<unknown> = Promise.resolve()
  return <T>(task: () => Promise<T>): Promise<T> => {
    const result = tail.then(task)
    // A failed task must not block the ones queued after it.
    tail = result.catch(() => undefined)
    return result
  }
}
