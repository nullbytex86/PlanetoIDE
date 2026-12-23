import { useEffect, useState } from 'react'

/** `true` until the time chosen with "Remind me later" has passed. */
export function useSnoozed(remindAt: string | null): boolean {
  const [now, setNow] = useState(() => Date.now())
  const until = remindAt === null ? 0 : Date.parse(remindAt)

  useEffect(() => {
    if (until === 0) return
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, until - Date.now()) + 50)
    return () => clearTimeout(timer)
  }, [until])

  return now < until
}
