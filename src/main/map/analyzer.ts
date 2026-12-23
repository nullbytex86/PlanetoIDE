import { lstat, readdir, readFile } from 'node:fs/promises'
import { extname, join, posix } from 'node:path'
import ts from 'typescript'
import type { MapCategory, MapNodeKind, ProjectMapNode, ProjectMapSnapshot } from '@shared/map'
import type { WorkspacePath } from '@shared/types'

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'out',
  'coverage',
  'artifacts',
  'test-results',
  '.next',
  '.vite',
])

const CODE_EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'])
const STYLE_EXTS = new Set(['.css', '.scss', '.less'])
const ASSET_EXTS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.svg',
  '.webp',
  '.gif',
  '.mp3',
  '.wav',
  '.ogg',
  '.woff',
  '.woff2',
])
const MAX_FILES = 500
const MAX_FILE_BYTES = 256 * 1024

interface ScannedFile {
  readonly relPath: WorkspacePath
  readonly absPath: string
  readonly ext: string
}

async function collectFiles(
  root: string,
  relDir: string,
  out: ScannedFile[],
): Promise<{ truncated: boolean }> {
  if (out.length >= MAX_FILES) return { truncated: true }
  const dirPath = relDir === '' ? root : join(root, relDir)
  let entries
  try {
    entries = await readdir(dirPath, { withFileTypes: true })
  } catch {
    return { truncated: false }
  }
  entries.sort((a, b) => a.name.localeCompare(b.name))
  for (const entry of entries) {
    if (out.length >= MAX_FILES) return { truncated: true }
    if (entry.isSymbolicLink()) continue
    const relPath = relDir === '' ? entry.name : `${relDir}/${entry.name}`
    const absPath = join(dirPath, entry.name)
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name) || entry.name.startsWith('.')) continue
      const sub = await collectFiles(root, relPath, out)
      if (sub.truncated) return { truncated: true }
    } else if (entry.isFile()) {
      out.push({
        relPath: relPath as WorkspacePath,
        absPath,
        ext: extname(entry.name).toLowerCase(),
      })
    }
  }
  return { truncated: false }
}

function classifyPath(relPath: string, kind: MapNodeKind): MapCategory {
  const lower = relPath.toLowerCase()
  if (kind === 'asset') return 'Assets'
  if (kind === 'config') return 'Configuration'
  if (kind === 'page' || /(^|\/)(pages|routes|views|screens)\//.test(lower)) return 'Pages'
  if (/(^|\/)(main|server|backend|api|ipc|preload|db|database)\//.test(lower)) return 'Backend'
  if (
    kind === 'component' ||
    kind === 'style' ||
    /(^|\/)(components|ui|topbar|sidebar|workbench|layout|styles|design)\//.test(lower)
  ) {
    return 'Design'
  }
  if (/(^|\/)(state|store|stores|hooks|logic|utils|services|lib)\//.test(lower)) return 'Logic'
  return 'Logic'
}

function isExported(node: ts.Node): boolean {
  const mods = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined
  return mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false
}

function isPascalCase(name: string): boolean {
  return /^[A-Z][A-Za-z0-9]*$/.test(name)
}

function resolveRelativeImport(fromRelPath: string, specifier: string): string | null {
  if (!specifier.startsWith('.')) return null
  const dir = posix.dirname(fromRelPath)
  const joined = posix.normalize(posix.join(dir === '.' ? '' : dir, specifier))
  return joined.replace(/\.(ts|tsx|js|jsx)$/, '')
}

function extractJsxTags(node: ts.Node, tags: Set<string>): void {
  if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
    const tag = node.tagName.getText()
    if (isPascalCase(tag)) tags.add(tag)
  }
  ts.forEachChild(node, (child) => extractJsxTags(child, tags))
}

function parseCodeFile(
  relPath: WorkspacePath,
  sourceText: string,
  ext: string,
): {
  readonly nodes: ProjectMapNode[]
  readonly rawDeps: readonly string[]
} {
  const kind =
    ext === '.tsx'
      ? ts.ScriptKind.TSX
      : ext === '.jsx'
        ? ts.ScriptKind.JSX
        : ext === '.js' || ext === '.mjs' || ext === '.cjs'
          ? ts.ScriptKind.JS
          : ts.ScriptKind.TS
  const sf = ts.createSourceFile(relPath, sourceText, ts.ScriptTarget.Latest, true, kind)
  const rawDeps: string[] = []
  const symbols: {
    name: string
    kind: MapNodeKind
    startLine: number
    endLine: number
    jsxChildren: string[]
  }[] = []

  const lineOf = (pos: number) => sf.getLineAndCharacterOfPosition(pos).line + 1

  for (const stmt of sf.statements) {
    if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier)) {
      const resolved = resolveRelativeImport(relPath, stmt.moduleSpecifier.text)
      if (resolved) rawDeps.push(resolved)
    }

    if (ts.isFunctionDeclaration(stmt) && stmt.name && isExported(stmt)) {
      const name = stmt.name.text
      const jsx = new Set<string>()
      extractJsxTags(stmt, jsx)
      const isComp = jsx.size > 0 || (isPascalCase(name) && (ext === '.tsx' || ext === '.jsx'))
      const nodeKind: MapNodeKind = isComp
        ? /Page|Screen|View$/.test(name)
          ? 'page'
          : 'component'
        : name.startsWith('use')
          ? 'hook'
          : 'module'
      symbols.push({
        name,
        kind: nodeKind,
        startLine: lineOf(stmt.getStart(sf)),
        endLine: lineOf(stmt.getEnd()),
        jsxChildren: [...jsx],
      })
    } else if (ts.isVariableStatement(stmt) && isExported(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name) || !decl.initializer) continue
        const name = decl.name.text
        const jsx = new Set<string>()
        extractJsxTags(decl.initializer, jsx)
        const isStore = /Store$/.test(name)
        const isComp = jsx.size > 0 || (isPascalCase(name) && (ext === '.tsx' || ext === '.jsx'))
        if (!isStore && !isComp && !name.startsWith('use')) continue
        const nodeKind: MapNodeKind = isStore ? 'store' : isComp ? 'component' : 'hook'
        symbols.push({
          name,
          kind: nodeKind,
          startLine: lineOf(stmt.getStart(sf)),
          endLine: lineOf(stmt.getEnd()),
          jsxChildren: [...jsx],
        })
      }
    } else if (ts.isClassDeclaration(stmt) && stmt.name && isExported(stmt)) {
      symbols.push({
        name: stmt.name.text,
        kind: 'service',
        startLine: lineOf(stmt.getStart(sf)),
        endLine: lineOf(stmt.getEnd()),
        jsxChildren: [],
      })
    }
  }

  if (symbols.length === 0) {
    const base = posix.basename(relPath, ext)
    const fallbackKind: MapNodeKind = /store/i.test(base)
      ? 'store'
      : ext === '.tsx' || ext === '.jsx'
        ? 'component'
        : 'module'
    const totalLines = sf.getLineAndCharacterOfPosition(sf.getEnd()).line + 1
    return {
      nodes: [
        {
          id: `${relPath}#file`,
          name: base,
          category: classifyPath(relPath, fallbackKind),
          kind: fallbackKind,
          path: relPath,
          startLine: 1,
          endLine: Math.max(1, totalLines),
          symbol: null,
          children: [],
          dependencies: rawDeps,
        },
      ],
      rawDeps,
    }
  }

  return {
    nodes: symbols.map((sym) => ({
      id: `${relPath}#${sym.name}`,
      name: sym.name,
      category: classifyPath(relPath, sym.kind),
      kind: sym.kind,
      path: relPath,
      startLine: sym.startLine,
      endLine: sym.endLine,
      symbol: sym.name,
      children: sym.jsxChildren,
      dependencies: rawDeps,
    })),
    rawDeps,
  }
}

export async function analyzeProjectMap(
  root: string,
  workspaceId: string,
): Promise<ProjectMapSnapshot> {
  const files: ScannedFile[] = []
  const { truncated } = await collectFiles(root, '', files)
  const nodes: ProjectMapNode[] = []

  for (const file of files) {
    if (CODE_EXTS.has(file.ext)) {
      try {
        const info = await lstat(file.absPath)
        if (info.size > MAX_FILE_BYTES) continue
        const text = await readFile(file.absPath, 'utf8')
        const parsed = parseCodeFile(file.relPath, text, file.ext)
        nodes.push(...parsed.nodes)
      } catch {
        // Skip unreadable files without failing the scan.
      }
    } else if (STYLE_EXTS.has(file.ext) || file.ext === '.html') {
      nodes.push({
        id: `${file.relPath}#file`,
        name: posix.basename(file.relPath),
        category: 'Design',
        kind: 'style',
        path: file.relPath,
        startLine: 1,
        endLine: 1,
        symbol: null,
        children: [],
        dependencies: [],
      })
    } else if (ASSET_EXTS.has(file.ext)) {
      nodes.push({
        id: `${file.relPath}#asset`,
        name: posix.basename(file.relPath),
        category: 'Assets',
        kind: 'asset',
        path: file.relPath,
        startLine: 1,
        endLine: 1,
        symbol: null,
        children: [],
        dependencies: [],
      })
    } else if (
      file.ext === '.json' &&
      /(package|tsconfig|eslint|prettier|config)/i.test(file.relPath)
    ) {
      nodes.push({
        id: `${file.relPath}#config`,
        name: posix.basename(file.relPath),
        category: 'Configuration',
        kind: 'config',
        path: file.relPath,
        startLine: 1,
        endLine: 1,
        symbol: null,
        children: [],
        dependencies: [],
      })
    }
  }

  return {
    workspaceId,
    nodes,
    scannedFiles: files.length,
    truncated,
    source: 'live',
  }
}
