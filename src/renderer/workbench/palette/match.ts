/** Fuzzy matching of the palette: the query has to appear in order, not necessarily together. */

const BOUNDARY = /[\s/\\._-]/

function scoreFrom(query: string, text: string, lower: string, start: number): number | null {
  let score = 0
  let previous = -2
  let from = start
  for (const character of query) {
    const at = lower.indexOf(character, from)
    if (at < 0) return null
    const before = text[at - 1]
    const wordStart =
      before === undefined ||
      BOUNDARY.test(before) ||
      (before === before.toLowerCase() && text[at] !== lower[at])
    score += 1 + (wordStart ? 8 : 0) + (at === previous + 1 ? 5 : 0)
    previous = at
    from = at + 1
  }
  return score
}

/** `null`: no match. Higher is better. A match inside the file name beats one across folders. */
export function matchScore(query: string, text: string): number | null {
  const needle = query.toLowerCase().replaceAll(' ', '')
  if (needle === '') return 0
  const lower = text.toLowerCase()
  const nameStart = lower.lastIndexOf('/') + 1
  const inName = scoreFrom(needle, text, lower, nameStart)
  const score = inName ?? scoreFrom(needle, text, lower, 0)
  if (score === null) return null
  const together = lower.includes(needle) ? 20 : 0
  const exact = lower.slice(nameStart) === needle ? 40 : 0
  // Shorter texts first among equals.
  return score + together + exact + (inName === null ? 0 : 30) - text.length / 1000
}

export const MAX_RESULTS = 100

/** The best matches, best first; an empty query keeps the given order. */
export function rank<T>(
  items: readonly T[],
  query: string,
  textOf: (item: T) => string,
  limit: number = MAX_RESULTS,
): T[] {
  if (query.trim() === '') return items.slice(0, limit)
  const scored: { readonly item: T; readonly score: number }[] = []
  for (const item of items) {
    const score = matchScore(query, textOf(item))
    if (score !== null) scored.push({ item, score })
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ item }) => item)
}
