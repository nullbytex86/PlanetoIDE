import type { Diagnostic, DiagnosticSeverity } from '@shared/types'
import { describe, expect, it } from 'vitest'
import { plural } from '../../../src/renderer/features/language/severity'
import { countDiagnostics } from '../../../src/renderer/features/language/useDiagnostics'
import { languageService } from '../../../src/renderer/mocks/language'
import { workspaceService } from '../../../src/renderer/mocks/workspace'

async function samples(): Promise<readonly Diagnostic[]> {
  const result = await languageService.getDiagnostics()
  if (!result.ok) throw new Error(result.error.message)
  return result.value
}

const sample = (severity: DiagnosticSeverity): Diagnostic => ({
  path: 'src/app.ts',
  range: { start: { line: 1, column: 1 }, end: { line: 1, column: 2 } },
  severity,
  message: severity,
  origin: 'sample',
})

describe('starter diagnostics shown in Problems', () => {
  it('counts each severity', () => {
    expect(countDiagnostics([])).toEqual({ error: 0, warning: 0, info: 0, hint: 0 })
    expect(
      countDiagnostics([sample('warning'), sample('error'), sample('warning'), sample('hint')]),
    ).toEqual({ error: 1, warning: 2, info: 0, hint: 1 })
  })

  it('finds every sample in the starter sources', async () => {
    const diagnostics = await samples()
    expect(countDiagnostics(diagnostics)).toEqual({ error: 0, warning: 0, info: 0, hint: 1 })
  })

  it('points each sample at a range inside its document and marks it as a sample', async () => {
    for (const { path, range, origin } of await samples()) {
      const document = await workspaceService.readDocument(path)
      if (!document.ok) throw new Error(document.error.message)
      const line = document.value.content.split('\n')[range.start.line - 1]
      expect(range.end.line).toBe(range.start.line)
      expect(range.start.column).toBeGreaterThanOrEqual(1)
      expect(range.end.column).toBeGreaterThan(range.start.column)
      expect(range.end.column).toBeLessThanOrEqual((line?.length ?? 0) + 1)
      expect(origin).toBe('sample')
    }
    expect(languageService.availability.state).toBe('demo')
  })

  it('words the totals in singular and plural', () => {
    expect([plural(1, 'error'), plural(2, 'warning'), plural(0, 'hint')]).toEqual([
      '1 error',
      '2 warnings',
      '0 hints',
    ])
  })
})
