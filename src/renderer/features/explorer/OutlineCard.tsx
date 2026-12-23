import { Atom, Box, Braces, Code2, Component, Hash, Heading, X } from 'lucide-react'
import { useMemo } from 'react'
import { cx } from '../../components/ui/cx'
import { tr } from '../../i18n/tr'
import { useWorkspaceStore } from '../../state/workspaceStore'

interface OutlineSymbol {
  readonly name: string
  readonly kind: 'interface' | 'function' | 'const' | 'class' | 'style' | 'heading'
  readonly line: number
}

const SYMBOL_PATTERNS: readonly {
  readonly kind: OutlineSymbol['kind']
  readonly regex: RegExp
}[] = [
  { kind: 'interface', regex: /^\s*(?:export\s+)?(?:interface|type)\s+([A-Za-z_$][\w$]*)/ },
  {
    kind: 'function',
    regex: /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/,
  },
  { kind: 'class', regex: /^\s*(?:export\s+)?class\s+([A-Za-z_$][\w$]*)/ },
  {
    kind: 'const',
    regex:
      /^\s*(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:\(|[A-Za-z])/,
  },
]

function extractSymbols(content: string, languageId: string | null): readonly OutlineSymbol[] {
  const lines = content.split('\n')
  const symbols: OutlineSymbol[] = []

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? ''
    if (languageId === 'css') {
      const m = /^\s*([.#@:][A-Za-z0-9_-]+)\s*\{/.exec(line)
      if (m?.[1]) symbols.push({ name: m[1], kind: 'style', line: i + 1 })
      continue
    }
    if (languageId === 'markdown') {
      const m = /^#{1,3}\s+(.+)$/.exec(line)
      if (m?.[1]) symbols.push({ name: m[1].trim(), kind: 'heading', line: i + 1 })
      continue
    }
    if (languageId === 'json') {
      const m = /^\s{2}"([^"]+)":/.exec(line)
      if (m?.[1]) symbols.push({ name: m[1], kind: 'const', line: i + 1 })
      continue
    }
    for (const pattern of SYMBOL_PATTERNS) {
      const m = pattern.regex.exec(line)
      if (m?.[1]) {
        symbols.push({ name: m[1], kind: pattern.kind, line: i + 1 })
        break
      }
    }
  }
  return symbols.slice(0, 8)
}

function SymbolIcon({ kind }: { readonly kind: OutlineSymbol['kind'] }) {
  switch (kind) {
    case 'interface':
      return <Atom aria-hidden="true" className="size-3.5 shrink-0 text-[#38BDF8]" />
    case 'function':
      return <Box aria-hidden="true" className="size-3.5 shrink-0 text-[#BC93FF]" />
    case 'class':
      return <Component aria-hidden="true" className="size-3.5 shrink-0 text-[#F59E0B]" />
    case 'style':
      return <Hash aria-hidden="true" className="size-3.5 shrink-0 text-[#60A5FA]" />
    case 'heading':
      return <Heading aria-hidden="true" className="size-3.5 shrink-0 text-[#C4B5FD]" />
    default:
      return <Braces aria-hidden="true" className="size-3.5 shrink-0 text-[#94A3B8]" />
  }
}

export interface OutlineCardProps {
  readonly onClose: () => void
  readonly onRevealLine?: (line: number) => void
}

/**
 * Bottom docked "Struktura projektu / Outline" card showing live extracted symbols
 * from the active editor file alongside a miniature visual code preview.
 */
export function OutlineCard({ onClose, onRevealLine }: OutlineCardProps) {
  const activePath = useWorkspaceStore((state) => state.activeDocumentPath)
  const openDocuments = useWorkspaceStore((state) => state.openDocuments)

  const doc = useMemo(
    () => openDocuments.find((d) => d.path === activePath) ?? null,
    [openDocuments, activePath],
  )

  const symbols = useMemo(() => (doc ? extractSymbols(doc.content, doc.languageId) : []), [doc])

  const previewLines = useMemo(() => {
    if (!doc) return []
    return doc.content
      .split('\n')
      .slice(0, 10)
      .map((raw) => {
        const indent = raw.match(/^\s*/)?.[0].length ?? 0
        const trimmed = raw.trim()
        const width = Math.min(100, Math.max(12, Math.round((trimmed.length / 54) * 100)))
        const tone =
          trimmed.startsWith('export') || trimmed.startsWith('import')
            ? 'bg-[#BC93FF]/65'
            : trimmed.startsWith('//') || trimmed.startsWith('/*')
              ? 'bg-[#64748B]/45'
              : trimmed.includes('interface') || trimmed.includes('function')
                ? 'bg-[#38BDF8]/65'
                : 'bg-[#94A3B8]/45'
        return { indent: Math.min(18, indent * 2), width, empty: trimmed.length === 0, tone }
      })
  }, [doc])

  const groupName = useMemo(() => {
    if (!doc) return 'Workspace'
    const parts = doc.path.split('/')
    return parts.length > 1 ? (parts[parts.length - 2] ?? doc.name) : doc.name
  }, [doc])

  return (
    <section
      aria-label={tr('Project outline')}
      className="mx-2.5 mb-2.5 shrink-0 overflow-hidden rounded-[10px] border border-[rgba(255,255,255,0.08)] bg-[#14151C]"
    >
      <header className="flex items-center justify-between gap-2 border-b border-[rgba(255,255,255,0.06)] px-3 py-2">
        <h3 className="truncate text-[12px] font-semibold tracking-tight text-[#E4E6EB]">
          {tr('Project outline')}
        </h3>
        <button
          type="button"
          aria-label={tr('Close Outline')}
          onClick={onClose}
          className="flex size-5 items-center justify-center rounded-[5px] text-[#999BA8] transition-colors hover:bg-[rgba(255,255,255,0.08)] hover:text-[#F4F4F6]"
        >
          <X aria-hidden="true" className="size-3.5" />
        </button>
      </header>

      <div className="flex items-stretch gap-2.5 p-2.5">
        {/* Left: Symbol tree */}
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex items-center gap-1.5 text-[12px] font-medium text-[#C4C8D4]">
            <Code2 aria-hidden="true" className="size-3.5 shrink-0 text-[#38BDF8]" />
            <span className="truncate">{groupName}</span>
          </div>

          {symbols.length > 0 ? (
            <ul className="flex flex-col gap-0.5 pl-3">
              {symbols.slice(0, 5).map((sym) => (
                <li key={`${sym.kind}-${sym.name}-${sym.line}`}>
                  <button
                    type="button"
                    onClick={() => onRevealLine?.(sym.line)}
                    className="flex w-full items-center gap-1.5 rounded-[5px] px-1.5 py-0.5 text-left text-[12px] text-[#B4B8C5] transition-colors hover:bg-[rgba(255,255,255,0.06)] hover:text-[#F4F4F6]"
                  >
                    <SymbolIcon kind={sym.kind} />
                    <span className="truncate">{sym.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="pl-3 text-[11px] text-[#727885]">{tr('No symbols in this file')}</p>
          )}
        </div>

        {/* Right: Mini code preview card */}
        <div
          aria-hidden="true"
          className="flex w-20 shrink-0 flex-col justify-center gap-[3px] rounded-[7px] border border-[rgba(255,255,255,0.07)] bg-[#0F1015] p-2"
        >
          {previewLines.length > 0 ? (
            previewLines.map((line, idx) =>
              line.empty ? (
                <div key={idx} className="h-[2px]" />
              ) : (
                <div
                  key={idx}
                  style={{
                    marginLeft: `${line.indent}px`,
                    width: `calc(${line.width}% - ${line.indent}px)`,
                  }}
                  className={cx('h-[2.5px] rounded-full', line.tone)}
                />
              ),
            )
          ) : (
            <div className="h-10 rounded-xs bg-white/[0.03]" />
          )}
        </div>
      </div>
    </section>
  )
}
