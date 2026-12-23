import type { ProjectInfo } from '@shared/types'

/**
 * Project shown by the shell until a workspace feature provides a real one.
 * `source: 'demo'` makes the UI label it.
 */
export const DEMO_PROJECT: ProjectInfo = {
  id: 'starter-workspace',
  name: 'Workspace',
  source: 'demo',
}
