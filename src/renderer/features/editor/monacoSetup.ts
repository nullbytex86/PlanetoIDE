/** Loads the parts of Monaco the editor uses and wires its workers. Imported lazily. */
import * as monaco from 'monaco-editor/editor/editor.api'
import 'monaco-editor/features/register.all'
import 'monaco-editor/languages/definitions/css/register'
import 'monaco-editor/languages/definitions/html/register'
import 'monaco-editor/languages/definitions/javascript/register'
import 'monaco-editor/languages/definitions/markdown/register'
import 'monaco-editor/languages/definitions/typescript/register'
import 'monaco-editor/languages/features/css/register'
import 'monaco-editor/languages/features/html/register'
import 'monaco-editor/languages/features/json/register'
import 'monaco-editor/languages/features/typescript/register'
// Same-origin module workers: they work under `worker-src 'self'`.
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import CssWorker from 'monaco-editor/languages/features/css/css.worker?worker'
import HtmlWorker from 'monaco-editor/languages/features/html/html.worker?worker'
import JsonWorker from 'monaco-editor/languages/features/json/json.worker?worker'
import TsWorker from 'monaco-editor/languages/features/typescript/ts.worker?worker'
import { useLanguageStore } from '../../state/languageStore'
import { currentMode, installLiveLanguage } from './liveLanguage'
import { createTsWorkerGate } from './tsWorkerGate'

const startTsWorker = createTsWorkerGate({
  mode: currentMode,
  onModeChange: (listener) => void useLanguageStore.subscribe(listener),
  target: window,
  isEditorEvent: (event) =>
    // A window opening under a resting pointer reports a move that moved nowhere.
    !(
      event instanceof PointerEvent &&
      event.type === 'pointermove' &&
      !event.movementX &&
      !event.movementY
    ) &&
    event.target instanceof Element &&
    event.target.closest('.monaco-editor') !== null,
})

self.MonacoEnvironment = {
  getWorker(_workerId: string, label: string): Worker | Promise<Worker> {
    switch (label) {
      case 'css':
      case 'scss':
      case 'less':
        return new CssWorker()
      case 'html':
      case 'handlebars':
      case 'razor':
        return new HtmlWorker()
      case 'json':
        return new JsonWorker()
      case 'javascript':
      case 'typescript':
        return startTsWorker(() => new TsWorker())
      default:
        return new EditorWorker()
    }
  },
}

installLiveLanguage(monaco)

export { monaco }
