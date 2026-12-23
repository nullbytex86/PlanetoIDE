/**
 * Right-hand status bar items: Git branch, diagnostics, project status, cursor, encoding,
 * language and active AI model.
 */
import type { LanguageId } from '@shared/types'
import { AI_MODEL_CATALOG } from '../../features/ai'
import { GitStatusItem } from '../../features/git'
import { DiagnosticsStatusItem } from '../../features/language'
import { useAiProvidersStore } from '../../state/aiProvidersStore'
import { useLayoutStore } from '../../state/layoutStore'
import { useSettingsStore } from '../../state/settingsStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { openActivity, openProblems } from './navigation'
import { tr } from '../../i18n/tr'

const LANGUAGE_LABELS: Readonly<Record<LanguageId, string>> = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  json: 'JSON',
  css: 'CSS',
  html: 'HTML',
  markdown: 'Markdown',
  plaintext: tr('Plain Text'),
}

const ITEM = 'flex h-full items-center gap-1.5 px-2'

function DocumentItems() {
  const languageId = useWorkspaceStore(
    (state) =>
      state.openDocuments.find((document) => document.path === state.activeDocumentPath)
        ?.languageId,
  )
  const cursor = useWorkspaceStore((state) => state.cursor)
  const disk = useWorkspaceStore(
    (state) =>
      state.openDocuments.find((document) => document.path === state.activeDocumentPath)?.disk,
  )
  const tabSize = useSettingsStore((state) => state.settings.editor.tabSize)

  if (languageId === undefined) return null
  return (
    <>
      {cursor && (
        <span className={ITEM}>
          {tr('Ln')} {cursor.line}
          {tr(', Col')} {cursor.column}
        </span>
      )}
      <span className={`${ITEM} max-[1440px]:hidden`}>
        {tr('Spaces:')} {tabSize}
      </span>
      <span className={`${ITEM} max-[1440px]:hidden`}>
        {disk?.hasBom ? tr('UTF-8 with BOM') : 'UTF-8'}
      </span>
      {disk && <span className={`${ITEM} max-[1440px]:hidden`}>{disk.eol.toUpperCase()}</span>}
      <span className={ITEM}>{LANGUAGE_LABELS[languageId]}</span>
    </>
  )
}

function ProjectStatusItem() {
  const status = useWorkspaceStore((state) => state.status)
  const unsaved = useWorkspaceStore(
    (state) => state.openDocuments.filter((document) => document.isDirty).length,
  )
  const label =
    status === 'error'
      ? tr('Project failed to load')
      : status !== 'ready'
        ? tr('Loading project')
        : unsaved > 0
          ? tr('{0} unsaved', unsaved)
          : tr('Ready')

  return (
    <span className={label === tr('Ready') ? `${ITEM} max-[1440px]:hidden` : ITEM}>{label}</span>
  )
}

function ActiveModelItem() {
  const selectedId = useAiProvidersStore((state) => state.selectedLiveModel)
  const model = AI_MODEL_CATALOG.find((m) => m.id === selectedId) ?? AI_MODEL_CATALOG[0]

  return (
    <button
      type="button"
      title={tr('Show AI Models')}
      onClick={() => useLayoutStore.getState().showPanel('rightSidebar')}
      className={`${ITEM} hover:bg-hover active:bg-pressed focus-visible:shadow-focus-inset outline-none max-[1000px]:hidden`}
    >
      {model?.name ?? 'Claude 3.5 Sonnet'}
    </button>
  )
}

const openSourceControl = () => openActivity('source-control')

export function StatusBarItems() {
  return (
    <>
      <GitStatusItem onOpen={openSourceControl} />
      <DiagnosticsStatusItem onOpen={openProblems} />
      <ProjectStatusItem />
      <DocumentItems />
      <ActiveModelItem />
    </>
  )
}
