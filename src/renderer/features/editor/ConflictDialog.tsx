import type { EditorDocument } from '@shared/types'
import { EditorDialog } from './EditorDialog'
import { tr } from '../../i18n/tr'

interface ConflictDialogProps {
  readonly document: EditorDocument
  readonly onCancel: () => void
  readonly onReload: () => void
  /** Writes the editor's content over the file, or creates a deleted file again. */
  readonly onOverwrite: () => void
  readonly onClose: () => void
}

/** Shown when a save was refused because the file changed or disappeared on disk. */
export function ConflictDialog({
  document,
  onCancel,
  onReload,
  onOverwrite,
  onClose,
}: ConflictDialogProps) {
  if (document.disk?.diskVersion === null) {
    return (
      <EditorDialog
        title={tr('{0} was deleted on disk', document.name)}
        description={tr(
          'Save it again to recreate the file, or close the tab and lose its content.',
        )}
        onCancel={onCancel}
        actions={[
          { label: tr('Save Again'), onSelect: onOverwrite },
          { label: tr('Close'), onSelect: onClose, tone: 'danger' },
        ]}
      />
    )
  }
  return (
    <EditorDialog
      title={tr('{0} changed on disk', document.name)}
      description={tr(
        'Reloading discards your edits. Overwriting replaces the changes made outside PlanetoIDE.',
      )}
      onCancel={onCancel}
      actions={[
        { label: tr('Reload from Disk'), onSelect: onReload },
        { label: tr('Overwrite'), onSelect: onOverwrite, tone: 'danger' },
      ]}
    />
  )
}
