/** Loads node-pty on first use, so that a broken native module cannot stop the app from starting. */
import { createRequire } from 'node:module'
import type * as NodePty from 'node-pty'
import type { SpawnPty } from './sessions'

export function loadSpawnPty(): SpawnPty | null {
  try {
    const load = createRequire(import.meta.url)
    const nodePty = load('node-pty') as typeof NodePty
    return (file, args, options) => nodePty.spawn(file, args, { ...options })
  } catch (error) {
    console.error('node-pty could not be loaded', error)
    return null
  }
}
