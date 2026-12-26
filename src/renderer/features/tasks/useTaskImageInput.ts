/** Takes photos for a task form: from the file picker, the clipboard or a drop. */
import {
  TASK_IMAGE_LIMIT,
  TASKS_MAX_BYTES,
  TASKS_SCHEMA_VERSION,
  type TaskImage,
} from '@shared/tasks'
import {
  useState,
  type ClipboardEvent,
  type Dispatch,
  type DragEvent,
  type SetStateAction,
} from 'react'
import { tr } from '../../i18n/tr'
import { useTasksStore } from '../../state/tasksStore'

/** Longer side of a stored photo, enough to read a screenshot. */
const MAX_SIDE = 1600
/** Left free so that tasks can still be added and edited once photos fill the file. */
const RESERVED_BYTES = 1024 * 1024

async function readImage(file: File): Promise<TaskImage | null> {
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    return {
      id: `img-${crypto.randomUUID()}`,
      name: file.name,
      dataUrl: canvas.toDataURL('image/webp', 0.85),
    }
  } catch {
    return null
  }
}

/** Bytes still free in the tasks file, not counting what the open form holds. */
function freeBytes(): number {
  const { projects, tasks } = useTasksStore.getState()
  // Formatted the way the main process writes it.
  const json = JSON.stringify({ version: TASKS_SCHEMA_VERSION, projects, tasks }, null, 2)
  return TASKS_MAX_BYTES - RESERVED_BYTES - new TextEncoder().encode(json).length
}

export function useTaskImageInput(
  images: readonly TaskImage[],
  setImages: Dispatch<SetStateAction<readonly TaskImage[]>>,
  /** The photos the task already has in the tasks file. */
  saved: readonly TaskImage[] = [],
) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const add = async (files: readonly File[]) => {
    const pictures = files.filter((file) => file.type.startsWith('image/'))
    if (busy || pictures.length === 0) return
    setBusy(true)
    setError('')

    let room = freeBytes()
    for (const image of images) {
      if (!saved.includes(image)) room -= image.dataUrl.length
    }
    const added: TaskImage[] = []
    for (const file of pictures) {
      if (images.length + added.length >= TASK_IMAGE_LIMIT) {
        setError(tr('A task can have up to {0} photos.', TASK_IMAGE_LIMIT))
        break
      }
      const image = await readImage(file)
      if (!image) {
        setError(tr('Could not read {0} as a photo.', file.name))
      } else if (image.dataUrl.length > room) {
        setError(tr('There is no room for more photos. Remove some from other tasks.'))
        break
      } else {
        room -= image.dataUrl.length
        added.push(image)
      }
    }
    if (added.length > 0) setImages((current) => [...current, ...added])
    setBusy(false)
  }

  const remove = (id: string) => {
    setError('')
    setImages((current) => current.filter((image) => image.id !== id))
  }

  return {
    busy,
    error,
    add,
    remove,
    /** Spread on the form, so a paste or a drop anywhere in it adds the photos. */
    targetProps: {
      onPaste: (event: ClipboardEvent) => {
        const files = [...event.clipboardData.files]
        // Text is pasted into the focused field as usual.
        if (!files.some((file) => file.type.startsWith('image/'))) return
        event.preventDefault()
        void add(files)
      },
      onDragOver: (event: DragEvent) => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault()
      },
      onDrop: (event: DragEvent) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        void add([...event.dataTransfer.files])
      },
    },
  }
}
