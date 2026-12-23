import { tr } from '../../../i18n/tr'
/**
 * Silences Monaco's built-in TypeScript providers while the language server answers, so that
 * nothing appears twice. Monaco registers them once per page and does not follow later changes of
 * `modeConfiguration`, therefore they are wrapped when they register and ask `isBlocked` on
 * every call. No Monaco import here.
 */
const GATED_LANGUAGES: readonly unknown[] = ['typescript', 'javascript']

/** `on`: demo. `off`: the language server answers. `syntax`: live folder that is not trusted. */
export type BuiltInMode = 'on' | 'off' | 'syntax'

/** First words of the message main sends when the folder was not trusted. */
const UNTRUSTED_PREFIX = tr('Folder not trusted')

/**
 * Without trust no server runs, so the built-in service takes over. It sees open files only,
 * therefore its semantic checks stay off: they would report every import as missing.
 */
export function builtInMode(isLive: boolean, message: string | null): BuiltInMode {
  if (!isLive) return 'on'
  return message?.startsWith(UNTRUSTED_PREFIX) ? 'syntax' : 'off'
}

const REGISTRATIONS = [
  'registerCompletionItemProvider',
  'registerSignatureHelpProvider',
  'registerHoverProvider',
  'registerDocumentHighlightProvider',
  'registerDefinitionProvider',
  'registerReferenceProvider',
  'registerDocumentSymbolProvider',
  'registerRenameProvider',
  'registerDocumentRangeFormattingEditProvider',
  'registerOnTypeFormattingEditProvider',
  'registerCodeActionProvider',
  'registerInlayHintsProvider',
] as const

/** Provider methods that produce a result; the rest (trigger characters, names) pass through. */
const ANSWERING = /^(provide|resolve|prepare)/

function gated(provider: object, isBlocked: () => boolean): object {
  return new Proxy(provider, {
    get(target, property): unknown {
      const value: unknown = Reflect.get(target, property)
      if (typeof value !== 'function') return value
      const answers = typeof property === 'string' && ANSWERING.test(property)
      return (...args: unknown[]): unknown => {
        if (answers && isBlocked()) return undefined
        return Reflect.apply(value, target, args)
      }
    },
  })
}

/**
 * Affects registrations made after this call, so register the providers of the language server
 * before it. `languages` is `monaco.languages`.
 */
export function gateBuiltInProviders(languages: object, isBlocked: () => boolean): void {
  for (const name of REGISTRATIONS) {
    const register: unknown = Reflect.get(languages, name)
    if (typeof register !== 'function') continue
    Reflect.set(languages, name, (selector: unknown, provider: unknown, ...rest: unknown[]) => {
      const isGated =
        GATED_LANGUAGES.includes(selector) && typeof provider === 'object' && provider !== null
      return Reflect.apply(register, languages, [
        selector,
        isGated ? gated(provider, isBlocked) : provider,
        ...rest,
      ])
    })
  }
}
