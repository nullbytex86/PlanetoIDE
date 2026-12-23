import type { GitStatus, OperationResult } from '@shared/types'
import { useEffect, useState } from 'react'
import { gitService } from '../../mocks/git'

/** The demo status; `null` until it has arrived. */
export function useDemoGitStatus(): OperationResult<GitStatus> | null {
  const [result, setResult] = useState<OperationResult<GitStatus> | null>(null)

  useEffect(() => {
    let current = true
    const unsubscribe = gitService.onStatusChange((status) => {
      setResult({ ok: true, value: status })
    })
    void gitService.getStatus().then((next) => {
      if (current) setResult(next)
    })
    return () => {
      current = false
      unsubscribe()
    }
  }, [])

  return result
}
