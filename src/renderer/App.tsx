import { useEffect } from 'react'
import { ErrorBoundary } from './components/ui/ErrorBoundary'
import { useDiscordPresence } from './features/discord/useDiscordPresence'
import { useSettingsStore } from './state/settingsStore'
import { Workbench } from './workbench/Workbench'

export function App() {
  const reducedMotion = useSettingsStore((state) => state.settings.appearance.reducedMotion)

  useDiscordPresence()

  useEffect(() => {
    document.documentElement.dataset['reducedMotion'] = reducedMotion
  }, [reducedMotion])

  return (
    <ErrorBoundary name="Workbench">
      <Workbench />
    </ErrorBoundary>
  )
}
