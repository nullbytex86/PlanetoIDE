import type { Diagnostic, DiagnosticSeverity, OperationResult } from '@shared/types'
import { useEffect, useMemo, useState } from 'react'
import { languageService } from '../../mocks/language'

export type DiagnosticCounts = Readonly<Record<DiagnosticSeverity, number>>

/** `null` until the first result has arrived. */
export function useDiagnostics(): OperationResult<readonly Diagnostic[]> | null {
  const [result, setResult] = useState<OperationResult<readonly Diagnostic[]> | null>(null)

  useEffect(() => {
    let current = true
    const unsubscribe = languageService.onDiagnosticsChange((diagnostics) => {
      setResult({ ok: true, value: diagnostics })
    })
    void languageService.getDiagnostics().then((next) => {
      if (current) setResult(next)
    })
    return () => {
      current = false
      unsubscribe()
    }
  }, [])

  return result
}

export function countDiagnostics(diagnostics: readonly Diagnostic[]): DiagnosticCounts {
  const counts = { error: 0, warning: 0, info: 0, hint: 0 }
  for (const { severity } of diagnostics) counts[severity] += 1
  return counts
}

/**
 * Project-wide totals per severity; `null` while loading or when they cannot be read.
 * The numbers are sample data: label them "Preview" wherever they are shown.
 */
export function useDiagnosticCounts(): DiagnosticCounts | null {
  const result = useDiagnostics()
  return useMemo(() => (result?.ok ? countDiagnostics(result.value) : null), [result])
}
