/** Real temporary directories for the file system tests. */
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const created: string[] = []

/** The `realpath`, because `%TEMP%` may contain 8.3 names or links. */
export async function temporaryDirectory(): Promise<string> {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'planeto-test-')))
  created.push(directory)
  return directory
}

export async function removeTemporaryDirectories(): Promise<void> {
  // `rm` removes a junction itself, never what it points to.
  await Promise.all(
    created
      .splice(0)
      .map((directory) =>
        rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }),
      ),
  )
}
