import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/500.css'
import '@fontsource/jetbrains-mono/700.css'
import './styles/global.css'
import { App } from './App'
import { planeto } from './services/planeto'
import { useSettingsStore } from './state/settingsStore'

const container = document.getElementById('root')
if (!container) throw new Error('Missing #root element')

// Native dialogs are shown by the main process, which has to be told the chosen language.
void planeto.app.setLanguage(useSettingsStore.getState().settings.general.language)
useSettingsStore.subscribe(({ settings }, previous) => {
  if (settings.general.language !== previous.settings.general.language) {
    void planeto.app.setLanguage(settings.general.language)
  }
})

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
