import { isPreviewablePage } from '@shared/preview-protocol'
import type { OperationResult } from '@shared/types'
import { planeto } from '../../services/planeto'
import { tr } from '../../i18n/tr'

/** The page to preview: the active HTML document, else the `index.html` of the folder. */
export function previewPageFor(activePath: string | null): string {
  return activePath !== null && isPreviewablePage(activePath) ? activePath : 'index.html'
}

export async function openPageExternally(
  workspaceId: string | null,
  page: string,
): Promise<OperationResult> {
  if (workspaceId === null) {
    return { ok: false, error: { code: 'NOT_FOUND', message: tr('Open a folder first.') } }
  }
  return planeto.preview.openExternal(workspaceId, page)
}
