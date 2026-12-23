import { TASK_IMAGE_LIMIT, type TaskImage } from '@shared/tasks'
import { ImagePlus, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { IconButton } from '../../components/ui/IconButton'
import { Modal } from '../../components/ui/Modal'
import { tr } from '../../i18n/tr'
import type { useTaskImageInput } from './useTaskImageInput'

/** Small previews of a task's photos; a click shows one in full. */
export function TaskThumbnails({
  images,
  onRemove,
}: {
  readonly images?: readonly TaskImage[] | undefined
  readonly onRemove?: (id: string) => void
}) {
  const [shown, setShown] = useState<TaskImage | null>(null)

  if (!images?.length) return null

  return (
    <>
      <ul className="flex flex-wrap gap-1.5">
        {images.map((image) => (
          <li key={image.id} className="relative">
            <button
              type="button"
              aria-label={tr('Show photo {0}', image.name)}
              title={image.name}
              onClick={() => setShown(image)}
              className="border-line hover:border-line-strong block overflow-hidden rounded-sm border"
            >
              <img src={image.dataUrl} alt="" draggable={false} className="size-12 object-cover" />
            </button>
            {onRemove && (
              <button
                type="button"
                aria-label={tr('Remove photo {0}', image.name)}
                onClick={() => onRemove(image.id)}
                className="border-line bg-popover text-fg-secondary hover:text-error absolute -top-1 -right-1 flex size-4 items-center justify-center rounded-full border"
              >
                <X aria-hidden="true" className="size-3" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {shown && (
        <Modal label={shown.name} onClose={() => setShown(null)} className="m-auto">
          <div className="flex flex-col gap-2 p-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-label text-fg min-w-0 truncate">{shown.name}</p>
              <IconButton label={tr('Close photo')} icon={X} onClick={() => setShown(null)} />
            </div>
            <img
              src={shown.dataUrl}
              alt={shown.name}
              className="max-h-[80vh] max-w-[85vw] object-contain"
            />
          </div>
        </Modal>
      )}
    </>
  )
}

/** The photo part of the new task and edit forms. */
export function TaskImagesField({
  images,
  input,
}: {
  readonly images: readonly TaskImage[]
  readonly input: ReturnType<typeof useTaskImageInput>
}) {
  const fileRef = useRef<HTMLInputElement>(null)

  return (
    <div className="flex flex-col gap-1.5 sm:col-span-4">
      <TaskThumbnails images={images} onRemove={input.remove} />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={input.busy || images.length >= TASK_IMAGE_LIMIT}
          onClick={() => fileRef.current?.click()}
          className="h-control border-line-control bg-card text-label text-fg hover:bg-hover flex items-center gap-1 rounded-sm border px-2.5 disabled:opacity-50"
        >
          <ImagePlus aria-hidden="true" className="size-3.5" />
          {tr('Add photos')}
        </button>
        <span className="text-caption text-fg-muted">
          {tr('or paste (Ctrl+V) or drop them here')}
        </span>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          data-testid="task-photo-input"
          onChange={(event) => {
            void input.add([...(event.target.files ?? [])])
            // So the same file can be picked again after removing it.
            event.target.value = ''
          }}
        />
      </div>
      {input.error && (
        <p role="alert" className="text-caption text-error">
          {input.error}
        </p>
      )}
    </div>
  )
}
