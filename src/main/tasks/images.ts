/** Puts the photos of a task where a terminal agent can open them. */
import { rmSync } from 'node:fs'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TaskAgent, TaskImage } from '@shared/tasks'

const DATA_URL = /^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/]+={0,2})$/

export const isImageDataUrl = (value: unknown): value is string =>
  typeof value === 'string' && DATA_URL.test(value)

export interface StagedImages {
  readonly folder: string
  readonly files: readonly string[]
  remove(): void
}

/**
 * Writes the photos to a temporary folder of their own, outside the project.
 * The file names are made here, so nothing from the task ends up in a path.
 */
export async function stageImages(images: readonly TaskImage[]): Promise<StagedImages> {
  const folder = await mkdtemp(join(tmpdir(), 'planeto-task-'))
  const remove = (): void => {
    try {
      rmSync(folder, { recursive: true, force: true })
    } catch {
      // Still open somewhere; the system clears its temporary folder later.
    }
  }
  try {
    const files: string[] = []
    for (const [index, image] of images.entries()) {
      const [, type, data] = DATA_URL.exec(image.dataUrl) ?? []
      if (!type || !data) continue
      const file = join(folder, `photo-${index + 1}.${type}`)
      await writeFile(file, Buffer.from(data, 'base64'))
      files.push(file)
    }
    return { folder, files, remove }
  } catch (error) {
    remove()
    throw error
  }
}

/** The task text with the places of its photos, which every agent can open. */
export function promptWithImages(prompt: string, files: readonly string[]): string {
  if (files.length === 0) return prompt
  return [
    prompt,
    '',
    'Photos are attached to this task. Open and look at each of them before you start:',
    ...files.map((file) => `- ${file}`),
  ].join('\n')
}

/** Codex takes the pictures themselves; the others must be let into their folder. */
export function imageArgs(agent: TaskAgent, staged: StagedImages): readonly string[] {
  return agent === 'codex'
    ? staged.files.map((file) => `--image=${file}`)
    : [`--add-dir=${staged.folder}`]
}
