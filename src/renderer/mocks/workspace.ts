/**
 * Starter workspace shown before a real folder is opened from disk.
 * Nothing here touches the filesystem at run time.
 */
import type {
  EditorDocument,
  FileNode,
  FileTreeNode,
  LanguageId,
  OperationResult,
  WorkspacePath,
  WorkspaceService,
} from '@shared/types'
import { DEMO_PROJECT } from '../services/project'

/** Opened when the starter workspace loads. */
export const MAIN_DOCUMENT_PATH: WorkspacePath = 'src/app.ts'

/** Folders expanded when the starter workspace loads. */
export const DEMO_EXPANDED_PATHS: readonly WorkspacePath[] = ['src', 'src/components']

const APP_TS = `// PlanetoIDE Starter Workspace
// Open any local folder via File -> Open Folder to work on your own project.

import { renderTopBar } from './components/TopBar'

export interface AppConfig {
  readonly theme: 'matte-dark'
  readonly version: string
  readonly debug: boolean
}

const CONFIG: AppConfig = {
  theme: 'matte-dark',
  version: '1.0.0',
  debug: false,
}

export function startApp(root: HTMLElement | null): void {
  if (!root) return
  renderTopBar(root, { title: 'Workspace', version: CONFIG.version })
}
`

const TOPBAR_TSX = `export interface TopBarProps {
  readonly title: string
  readonly version: string
}

export function renderTopBar(container: HTMLElement, props: TopBarProps): void {
  const header = document.createElement('header')
  header.className = 'app-topbar'
  header.textContent = \`\${props.title} v\${props.version}\`
  container.prepend(header)
}
`

const THEME_CSS = `:root {
  --bg-canvas: #0e1013;
  --bg-surface: #14171c;
  --fg-primary: #e6e8ec;
  --line-subtle: rgba(255, 255, 255, 0.08);
}

.app-topbar {
  display: flex;
  align-items: center;
  height: 40px;
  padding: 0 14px;
  background: var(--bg-surface);
  border-bottom: 1px solid var(--line-subtle);
  color: var(--fg-primary);
}
`

const PACKAGE_JSON = `{
  "name": "starter-workspace",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build"
  }
}
`

const README = `# Workspace

Open a local project folder (**File → Open Folder**) to edit files on disk, run Git commands, and inspect your project map.
`

function file(path: WorkspacePath, languageId: LanguageId | null): FileNode {
  return { kind: 'file', path, name: path.slice(path.lastIndexOf('/') + 1), languageId }
}

const TREE: readonly FileTreeNode[] = [
  {
    kind: 'directory',
    path: 'src',
    name: 'src',
    children: [
      {
        kind: 'directory',
        path: 'src/components',
        name: 'components',
        children: [file('src/components/TopBar.tsx', 'typescript')],
      },
      {
        kind: 'directory',
        path: 'src/styles',
        name: 'styles',
        children: [file('src/styles/theme.css', 'css')],
      },
      file('src/app.ts', 'typescript'),
    ],
  },
  file('package.json', 'json'),
  file('README.md', 'markdown'),
]

const CONTENTS: ReadonlyMap<WorkspacePath, string> = new Map([
  ['src/app.ts', APP_TS],
  ['src/components/TopBar.tsx', TOPBAR_TSX],
  ['src/styles/theme.css', THEME_CSS],
  ['package.json', PACKAGE_JSON],
  ['README.md', README],
])

function findFile(nodes: readonly FileTreeNode[], path: WorkspacePath): FileNode | null {
  for (const node of nodes) {
    if (node.kind === 'file') {
      if (node.path === path) return node
    } else {
      const found = findFile(node.children, path)
      if (found) return found
    }
  }
  return null
}

function readDocument(path: WorkspacePath): OperationResult<EditorDocument> {
  const node = findFile(TREE, path)
  if (!node) {
    return { ok: false, error: { code: 'NOT_FOUND', message: 'File not found in the project.' } }
  }
  const content = CONTENTS.get(path)
  if (node.languageId === null || content === undefined) {
    return {
      ok: false,
      error: {
        code: 'NOT_AVAILABLE',
        message: `${node.name} cannot be opened as text.`,
      },
    }
  }
  return {
    ok: true,
    value: {
      path,
      name: node.name,
      languageId: node.languageId,
      content,
      isDirty: false,
      isReadOnly: false,
      source: 'demo',
    },
  }
}

export const workspaceService: WorkspaceService = {
  availability: {
    state: 'demo',
    reason: 'Starter workspace. Open a local folder to save changes to disk.',
  },
  getProject: () => Promise.resolve({ ok: true, value: DEMO_PROJECT }),
  getTree: () => Promise.resolve({ ok: true, value: TREE }),
  readDocument: (path) => Promise.resolve(readDocument(path)),
}
