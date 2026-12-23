/** The native "unsaved changes" question. */
import { dialog, type BrowserWindow, type MessageBoxOptions } from 'electron'
import type { UnsavedChoice } from '@shared/types'
import { localize } from './core/localize'

export async function showUnsavedDialog(
  window: BrowserWindow | null,
  count: number,
  canSave: boolean,
): Promise<UnsavedChoice> {
  const choices: readonly { readonly label: string; readonly choice: UnsavedChoice }[] = [
    ...(canSave ? [{ label: localize('Save All'), choice: 'save' } as const] : []),
    { label: localize("Don't Save"), choice: 'discard' },
    { label: localize('Cancel'), choice: 'cancel' },
  ]
  const cancelId = choices.length - 1
  const options: MessageBoxOptions = {
    type: 'warning',
    title: 'PlanetoIDE',
    message: localize(`You have unsaved changes in ${count} ${count === 1 ? 'file' : 'files'}.`),
    detail: localize('Changes that are not saved will be lost.'),
    buttons: choices.map(({ label }) => label),
    // Never "Don't Save" by default.
    defaultId: canSave ? 0 : cancelId,
    cancelId,
    noLink: true,
  }
  // Looked up on `dialog` at call time, so that end-to-end tests can replace it.
  const { response } = await (window === null
    ? dialog.showMessageBox(options)
    : dialog.showMessageBox(window, options))
  return choices[response]?.choice ?? 'cancel'
}
