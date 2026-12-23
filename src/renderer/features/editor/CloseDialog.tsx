import type { EditorDocument } from '@shared/types'
import { EditorDialog } from './EditorDialog'
import { tr } from '../../i18n/tr'

interface CloseDialogProps {
  readonly document: EditorDocument
  readonly onCancel: () => void
  readonly onDiscard: () => void
  readonly onSave: () => void
}

/** Question before a tab with unsaved changes is closed. The demo project offers no Save. */
export function CloseDialog({ document, onCancel, onDiscard, onSave }: CloseDialogProps) {
  if (document.source === 'demo') {
    return (
      <EditorDialog
        title={tr('Discard unsaved changes?')}
        description={tr(
          'Closing {0} discards your edits. The demo project is not saved.',
          document.name,
        )}
        onCancel={onCancel}
        actions={[{ label: tr('Discard changes'), onSelect: onDiscard, tone: 'danger' }]}
      />
    )
  }
  return (
    <EditorDialog
      title={tr('Save changes to {0}?', document.name)}
      description={tr('Your edits are lost if you close the file without saving.')}
      onCancel={onCancel}
      actions={[
        { label: tr("Don't Save"), onSelect: onDiscard, tone: 'danger' },
        { label: tr('Save'), onSelect: onSave, tone: 'primary' },
      ]}
    />
  )
}
