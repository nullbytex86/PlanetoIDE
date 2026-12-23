/** Language services of the live project (docs/PHASE4.md, sections 2 and 8). */
import {
  LANGUAGE_INVOKE_ALLOWLIST,
  type LanguageEventMap,
  type LanguageInvokeMap,
} from '@shared/language'
import type { ToolContext, ToolDomain } from '../core/tool-domain'
import { launchServer, resolveServerBundle } from './server-process'
import { createLanguageService } from './service'
import { LANGUAGE_VALIDATORS } from './validate'

export function createLanguageDomain(
  context: ToolContext<LanguageEventMap>,
): ToolDomain<LanguageInvokeMap> {
  const service = createLanguageService(context, {
    findBundle: resolveServerBundle,
    launch: (bundle) => launchServer(bundle),
  })
  return {
    allowlist: LANGUAGE_INVOKE_ALLOWLIST,
    validators: LANGUAGE_VALIDATORS,
    handlers: service.handlers,
    onWorkspaceClosed: service.onWorkspaceClosed,
    onFilesChanged: service.onFilesChanged,
  }
}
