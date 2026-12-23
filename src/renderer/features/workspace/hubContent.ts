import { tr } from '../../i18n/tr'
/** Static starter content of the workspace hub sections. Colors are design tokens. */
const token = (name: string) => ({ name, value: `var(--${name})` })

export const DEMO_PALETTES = [
  {
    name: 'Architectural Graphite',
    colors: ['accent-blue', 'accent-purple', 'accent-cyan', 'accent-pink'].map(token),
  },
]

export const DEMO_MEMORIES = [
  {
    title: tr('Visual style'),
    body: tr('Minimalist architectural dark mode with crisp 1px borders and clean typography.'),
  },
  {
    title: tr('Code style'),
    body: tr('Strict TypeScript modules with clear separation between UI components and state.'),
  },
]

export const DEMO_TRIGGERS = [
  { title: tr('On error'), body: tr('Ask your connected AI provider to explain the diagnostic.') },
  { title: tr('On commit'), body: tr('Summarize staged changes in Source Control.') },
]
