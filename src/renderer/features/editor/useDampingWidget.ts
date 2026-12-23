/**
 * Places the damping widget under the `friction:` value of the demo `main.js`: a view zone
 * makes room, a content widget (which receives pointer and keyboard input) fills it.
 */
import type { WorkspacePath } from '@shared/types'
import { useEffect, useRef, useState } from 'react'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { monaco } from './monacoSetup'
import { revealOnFirstOpen } from './revealWidget'

const DEMO_PATH: WorkspacePath = 'main.js'
/** The numeric setting only; `friction: [0, 0.2]` in the limits table does not match. */
const ANCHOR = /^(\s*)friction:\s*\d*\.?\d+\s*,/
/** Swatch row (26) + gap (4) + slider row (24) + margins. */
const ZONE_HEIGHT = 60

function findAnchor(model: monaco.editor.ITextModel): monaco.IPosition | null {
  const lines = model.getLinesContent()
  for (const [index, line] of lines.entries()) {
    const match = ANCHOR.exec(line)
    if (match) return { lineNumber: index + 1, column: (match[1]?.length ?? 0) + 1 }
  }
  return null
}

export function useDampingWidget(
  editor: monaco.editor.IStandaloneCodeEditor | null,
  path: WorkspacePath | null,
) {
  const [node] = useState(() => {
    const element = document.createElement('div')
    element.style.zIndex = '10'
    // Keys typed in the widget must not reach the editor's keybindings.
    element.addEventListener('keydown', (event) => event.stopPropagation())
    return element
  })
  const anchorRef = useRef<monaco.IPosition | null>(null)
  const [available, setAvailable] = useState(false)
  const isDemo = useWorkspaceStore((state) =>
    state.openDocuments.some(
      (document) => document.path === DEMO_PATH && document.source === 'demo',
    ),
  )

  useEffect(() => {
    const model = editor?.getModel()
    if (!editor || !model || path !== DEMO_PATH || !isDemo) return

    let zoneId: string | null = null
    const widget: monaco.editor.IContentWidget = {
      getId: () => 'planeto.damping',
      getDomNode: () => node,
      getPosition: () =>
        anchorRef.current && {
          position: anchorRef.current,
          preference: [monaco.editor.ContentWidgetPositionPreference.BELOW],
        },
    }
    const place = () => {
      const next = findAnchor(model)
      const moved = next?.lineNumber !== anchorRef.current?.lineNumber
      anchorRef.current = next
      if (moved || (next && zoneId === null)) {
        editor.changeViewZones((accessor) => {
          if (zoneId !== null) accessor.removeZone(zoneId)
          zoneId =
            next &&
            accessor.addZone({
              afterLineNumber: next.lineNumber,
              heightInPx: ZONE_HEIGHT,
              domNode: document.createElement('div'),
            })
        })
      }
      editor.layoutContentWidget(widget)
      setAvailable(next !== null)
    }

    anchorRef.current = null
    editor.addContentWidget(widget)
    place()
    const subscription = model.onDidChangeContent(place)
    const anchor = findAnchor(model)
    const stopReveal = anchor ? revealOnFirstOpen(editor, anchor) : null

    return () => {
      stopReveal?.()
      subscription.dispose()
      editor.removeContentWidget(widget)
      editor.changeViewZones((accessor) => {
        if (zoneId !== null) accessor.removeZone(zoneId)
      })
      anchorRef.current = null
      setAvailable(false)
    }
  }, [editor, path, isDemo, node])

  return { node, available, anchorRef }
}
