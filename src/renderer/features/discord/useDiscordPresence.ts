import { useEffect } from 'react'
import { planeto } from '../../services/planeto'
import { useAiProvidersStore } from '../../state/aiProvidersStore'
import { useAiStore } from '../../state/aiStore'
import { useLayoutStore } from '../../state/layoutStore'
import { useSettingsStore } from '../../state/settingsStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { derivePresence } from './presence'

/** "Coding" and "Using AI" expire without any store change. */
const REFRESH_MS = 15_000

function currentModel(): string | null {
  const { activeProvider, selectedLiveModel, modelsByProvider } = useAiProvidersStore.getState()
  if (activeProvider === 'demo' || selectedLiveModel === null) return null
  const models = modelsByProvider[activeProvider] ?? []
  return models.find(({ id }) => id === selectedLiveModel)?.label ?? selectedLiveModel
}

function isDebugVisible(): boolean {
  const { layout, autoHidden } = useLayoutStore.getState()
  if (layout.zen) return false
  const { visible, activeActivity, activeBottomTab } = layout
  return (
    (activeActivity === 'debug' && visible.primarySidebar && !autoHidden.primarySidebar) ||
    (activeBottomTab === 'debug-console' && visible.bottomPanel && !autoHidden.bottomPanel)
  )
}

/** Keeps the main process informed about what Discord may show. */
export function useDiscordPresence(): void {
  useEffect(() => {
    const api = planeto.discord
    if (!api) return

    let editedAt: number | null = null
    let aiEndedAt: number | null = null
    let lastSent: string | null = null

    const sync = (): void => {
      const { project, activeDocumentPath, openDocuments } = useWorkspaceStore.getState()
      const model = currentModel()
      const presence = derivePresence({
        settings: useSettingsStore.getState().settings.discord,
        project: project && {
          id: project.id,
          name: project.name,
          isLive: project.source === 'live',
        },
        fileName: openDocuments.find(({ path }) => path === activeDocumentPath)?.name ?? null,
        aiModel: model,
        // The demo provider is not a model at work.
        aiRunning: model !== null && useAiStore.getState().running,
        debugVisible: isDebugVisible(),
        editedAt,
        aiEndedAt,
        now: Date.now(),
      })
      const next = JSON.stringify(presence)
      if (next === lastSent) return
      lastSent = next
      void api.update(presence)
    }

    const unsubscribe = [
      useWorkspaceStore.subscribe((state, previous) => {
        if (state.openDocuments !== previous.openDocuments) {
          const at = ({ openDocuments }: typeof state) =>
            openDocuments.find(({ path }) => path === state.activeDocumentPath)
          const now = at(state)
          const before = at(previous)
          // A file reloaded from disk is not dirty.
          if (now?.isDirty && before && now.content !== before.content) editedAt = Date.now()
        }
        sync()
      }),
      useAiStore.subscribe((state, previous) => {
        if (state.running === previous.running) return
        if (!state.running && currentModel() !== null) aiEndedAt = Date.now()
        sync()
      }),
      useAiProvidersStore.subscribe(sync),
      useLayoutStore.subscribe(sync),
      useSettingsStore.subscribe(sync),
    ]
    const timer = setInterval(sync, REFRESH_MS)
    sync()

    return () => {
      clearInterval(timer)
      unsubscribe.forEach((stop) => stop())
    }
  }, [])
}
