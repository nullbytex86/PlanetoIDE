/**
 * Starter source control state shown before a real Git repository is opened.
 * Paths match `mocks/workspace.ts`.
 */
import type { GitService, GitStatus } from '@shared/types'

const DEMO_STATUS: GitStatus = {
  branch: 'main',
  ahead: 0,
  behind: 0,
  changes: [
    { path: 'src/app.ts', kind: 'modified', staged: false },
    { path: 'src/components/TopBar.tsx', kind: 'modified', staged: false },
    { path: 'src/styles/theme.css', kind: 'added', staged: true },
  ],
}

export const gitService: GitService = {
  availability: {
    state: 'demo',
    reason: 'Open a local folder with a Git repository to use source control.',
  },
  getStatus: () => Promise.resolve({ ok: true, value: DEMO_STATUS }),
  onStatusChange: () => () => {},
}
