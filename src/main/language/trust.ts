/**
 * The question asked before the language server starts for a folder (docs/PHASE4.md, section
 * 11). `tsserver` opens whatever the project names, also UNC paths, and Windows may then send
 * the user's NTLM hash to that host. Pure module.
 */
import type { MessageBoxOptions } from 'electron'
import { localize } from '../core/localize'

/**
 * Sent as the message of the `failed` state. The renderer recognises the first words and keeps
 * Monaco's built-in features on (`features/editor/liveLanguage/builtInGate.ts`).
 */
export const UNTRUSTED_MESSAGE =
  'Folder not trusted: the language server was not started. The editor offers only its built-in features for open files. Restart the language server to be asked again.'

/** Index of the button that grants trust; every other answer refuses. */
export const TRUST_ANSWER = 0

export const TRUST_QUESTION: MessageBoxOptions = {
  type: 'warning',
  title: 'PlanetoIDE',
  message: localize('Trust this folder and start the language server?'),
  detail: [
    localize(
      'The TypeScript language server reads the files that this folder names, for example in tsconfig.json or in reference comments. Such a name can point to a network computer, and Windows may then send your sign-in data (NTLM hash) to it.',
    ),
    '',
    localize(
      'Trust the folder only if you know where it comes from. Without trust the editor offers only its built-in features.',
    ),
  ].join('\n'),
  buttons: [localize('Trust Folder'), localize('Cancel')],
  defaultId: 1,
  cancelId: 1,
  noLink: true,
}
