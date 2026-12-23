/** Initial and minimum window size for a given display. Pure module (no electron). */

export interface Size {
  readonly width: number
  readonly height: number
}

const DEFAULT_SIZE: Size = { width: 1600, height: 960 }
const MINIMUM_SIZE: Size = { width: 960, height: 600 }

function fit(size: Size, workArea: Size): Size {
  return {
    width: Math.min(size.width, workArea.width),
    height: Math.min(size.height, workArea.height),
  }
}

/** Neither size exceeds the work area (DIP), so scaled 1366x768 displays stay usable. */
export function windowSizes(workArea: Size): { readonly initial: Size; readonly minimum: Size } {
  return { initial: fit(DEFAULT_SIZE, workArea), minimum: fit(MINIMUM_SIZE, workArea) }
}
