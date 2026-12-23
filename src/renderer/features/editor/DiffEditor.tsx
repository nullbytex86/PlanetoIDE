/** The Monaco diff editor. Its two models live exactly as long as the view. Loaded lazily. */
import { useEffect, useRef } from 'react'
import type { DiffContent } from '../../state/diffStore'
import { useResolvedReducedMotion, useSettingsStore } from '../../state/settingsStore'
import { monaco } from './monacoSetup'
import { defineEditorTheme, readToken, THEME_NAME } from './theme'

/** A scheme of its own keeps these models apart from the open documents. */
const SCHEME = 'planeto-diff'
let created = 0

/**
 * Monaco's diff editor drops the `originalAriaLabel` options when it syncs its own options, leaving
 * both sides unnamed, so the label is put back whenever it is cleared. The listener goes with the
 * editor.
 */
function keepLabel(side: monaco.editor.ICodeEditor, ariaLabel: string): void {
  const apply = () => {
    if (side.getOption(monaco.editor.EditorOption.ariaLabel) !== ariaLabel) {
      side.updateOptions({ ariaLabel })
    }
  }
  side.onDidChangeConfiguration(apply)
  apply()
}

export default function DiffEditor({ diff }: { readonly diff: DiffContent }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const { fontSize, tabSize, wordWrap } = useSettingsStore((state) => state.settings.editor)
  const reducedMotion = useResolvedReducedMotion()
  const { original, modified, languageId, originalLabel, modifiedLabel } = diff

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    defineEditorTheme()
    created += 1
    const model = (side: 'original' | 'modified', text: string) => {
      const uri = monaco.Uri.from({ scheme: SCHEME, path: `/${created}/${side}` })
      const result = monaco.editor.createModel(text, languageId, uri)
      result.updateOptions({ tabSize, indentSize: tabSize })
      return result
    }
    const models = { original: model('original', original), modified: model('modified', modified) }
    const editor = monaco.editor.createDiffEditor(container, {
      theme: THEME_NAME,
      readOnly: true,
      originalEditable: false,
      originalAriaLabel: `${originalLabel}, read-only`,
      modifiedAriaLabel: `${modifiedLabel}, read-only`,
      automaticLayout: true,
      fontFamily: readToken('--family-code'),
      fontSize,
      lineHeight: Math.round((fontSize * 22) / 14),
      wordWrap: wordWrap ? 'on' : 'off',
      // Whitespace changes are changes too.
      ignoreTrimWhitespace: false,
      renderValidationDecorations: 'off',
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      smoothScrolling: !reducedMotion,
      fixedOverflowWidgets: true,
      unusualLineTerminators: 'off',
    })
    editor.setModel(models)
    keepLabel(editor.getOriginalEditor(), `${originalLabel}, read-only`)
    keepLabel(editor.getModifiedEditor(), `${modifiedLabel}, read-only`)
    const firstDiff = editor.onDidUpdateDiff(() => {
      firstDiff.dispose()
      editor.revealFirstDiff()
    })

    return () => {
      firstDiff.dispose()
      // The editor goes first: a model must not be disposed while a widget still shows it.
      // Detaching also cancels a comparison that is still being computed.
      editor.setModel(null)
      editor.dispose()
      models.original.dispose()
      models.modified.dispose()
    }
  }, [
    original,
    modified,
    languageId,
    originalLabel,
    modifiedLabel,
    fontSize,
    tabSize,
    wordWrap,
    reducedMotion,
  ])

  return <div ref={containerRef} className="h-full w-full" />
}
