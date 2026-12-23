/**
 * Starter Language Services shown before a real folder is opened.
 */
import type {
  Diagnostic,
  DiagnosticSeverity,
  LanguageService,
  OperationResult,
  WorkspacePath,
} from '@shared/types'
import { workspaceService } from './workspace'

interface Sample {
  readonly path: WorkspacePath
  readonly line: string
  readonly target: string
  readonly severity: DiagnosticSeverity
  readonly message: string
}

const SAMPLES: readonly Sample[] = [
  {
    path: 'src/styles/theme.css',
    line: '--line-subtle: rgba(255, 255, 255, 0.08);',
    target: 'rgba(255, 255, 255, 0.08)',
    severity: 'hint',
    message: 'Consider extracting shared border opacity tokens.',
  },
]

function locate(sample: Sample, content: string): Diagnostic | null {
  const lines = content.split('\n')
  const index = lines.findIndex((text) => text.trim() === sample.line)
  const offset = lines[index]?.indexOf(sample.target) ?? -1
  if (offset < 0) return null
  const line = index + 1
  return {
    path: sample.path,
    range: {
      start: { line, column: offset + 1 },
      end: { line, column: offset + sample.target.length + 1 },
    },
    severity: sample.severity,
    message: sample.message,
    origin: 'sample',
  }
}

async function getDiagnostics(): Promise<OperationResult<readonly Diagnostic[]>> {
  const diagnostics: Diagnostic[] = []
  for (const sample of SAMPLES) {
    const document = await workspaceService.readDocument(sample.path)
    if (!document.ok) return document
    const diagnostic = locate(sample, document.value.content)
    if (diagnostic) diagnostics.push(diagnostic)
  }
  return { ok: true, value: diagnostics }
}

export const languageService: LanguageService = {
  availability: {
    state: 'demo',
    reason: 'Open a local folder to run live TypeScript and ESLint diagnostics.',
  },
  getDiagnostics,
  onDiagnosticsChange: () => () => {},
}
