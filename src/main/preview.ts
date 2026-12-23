/** Decides which folder the Live Preview serves. No electron imports: the ports are injected. */
import { relative, sep } from 'node:path'
import type { MessageBoxOptions } from 'electron'
import { isPreviewablePage, PREVIEW_ORIGIN } from '@shared/preview-protocol'
import type { OperationResult, WorkspacePath } from '@shared/types'
import { failure, success } from './core/ipc-guard'
import { resolveRealFile, resolveRequestPath } from './core/paths'
import type { ToolWorkspace } from './core/tool-domain'
import { isInsideOrEqual, resolveExisting } from './workspace/path-guard'

export interface ServedFile {
  readonly filePath: string
  /** The requested name, which decides the content type. */
  readonly name: string
}

export interface PreviewPorts {
  readonly getWorkspace: (workspaceId: string) => ToolWorkspace | null
  /** `null` while another dialog is open. */
  readonly confirm: (question: MessageBoxOptions) => Promise<number | null>
  readonly openPath: (path: string) => Promise<string>
  readonly isPolish: () => boolean
}

export interface Preview {
  /** Asks the user once per opened folder before its scripts may run. */
  start(workspaceId: string, path: WorkspacePath): Promise<OperationResult>
  openExternal(workspaceId: string, path: WorkspacePath): Promise<OperationResult>
  /**
   * The file a preview request may read, or `null`. Hidden entries (`.git`, `.env`) and the data of
   * the IDE are never served, and closing the folder revokes everything.
   */
  file(requestUrl: string): Promise<ServedFile | null>
}

function question(polish: boolean): MessageBoxOptions {
  return {
    type: 'warning',
    title: 'PlanetoIDE',
    message: polish
      ? 'Uruchomić podgląd plików tego folderu?'
      : 'Start a preview of the files in this folder?',
    detail: polish
      ? 'Skrypty stron z tego folderu zostaną uruchomione. Mogą czytać jego pliki (poza ukrytymi, np. .env) i łączyć się z internetem. Uruchamiaj tylko projekty, którym ufasz.'
      : 'Scripts of the pages in this folder will run. They can read its files (except hidden ones, such as .env) and use the network. Start it only for projects you trust.',
    buttons: polish ? ['Anuluj', 'Uruchom podgląd'] : ['Cancel', 'Start preview'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  }
}

function isHidden(filePath: string, root: string): boolean {
  return relative(root, filePath)
    .split(sep)
    .some((segment) => segment.startsWith('.'))
}

export function createPreview(ports: PreviewPorts): Preview {
  let approvedId: string | null = null

  async function resolvePage(
    workspaceId: string,
    path: WorkspacePath,
  ): Promise<OperationResult<string>> {
    const workspace = ports.getWorkspace(workspaceId)
    if (workspace === null) return failure('NOT_FOUND', 'That folder is no longer open.')
    if (!isPreviewablePage(path)) {
      return failure('UNSUPPORTED_CONTENT', 'Only HTML pages can be previewed.')
    }
    return resolveExisting(workspace.guard, path)
  }

  return {
    async start(workspaceId, path) {
      const page = await resolvePage(workspaceId, path)
      if (!page.ok) return page
      if (approvedId !== workspaceId) {
        const choice = await ports.confirm(question(ports.isPolish()))
        if (choice === null) return failure('NOT_AVAILABLE', 'Another dialog is already open.')
        if (choice !== 1) return failure('CANCELLED', 'The preview was not started.')
        if (ports.getWorkspace(workspaceId) === null) {
          return failure('NOT_FOUND', 'That folder is no longer open.')
        }
        approvedId = workspaceId
      }
      return success()
    },

    async openExternal(workspaceId, path) {
      const page = await resolvePage(workspaceId, path)
      if (!page.ok) return page
      const error = await ports.openPath(page.value)
      return error === '' ? success() : failure('IO_ERROR', 'The page could not be opened.')
    },

    async file(requestUrl) {
      const guard = approvedId === null ? null : ports.getWorkspace(approvedId)?.guard
      if (!guard) return null
      const requested = resolveRequestPath(requestUrl, PREVIEW_ORIGIN, guard.root)
      if (requested === null) return null
      const filePath = await resolveRealFile(requested, guard.root)
      if (filePath === null || isInsideOrEqual(filePath, guard.protectedDirectory)) return null
      // Both names: a link with an ordinary name may lead to a hidden file.
      if (isHidden(requested, guard.root) || isHidden(filePath, guard.root)) return null
      return { filePath, name: requested }
    },
  }
}
