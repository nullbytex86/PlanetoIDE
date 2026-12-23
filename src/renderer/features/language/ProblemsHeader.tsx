import type { ReactNode } from 'react'

export interface ProblemsHeaderProps {
  readonly title: string
  readonly children: ReactNode
}

/** One compact line above the list; long messages wrap instead of being cut off. */
export function ProblemsHeader({ title, children }: ProblemsHeaderProps) {
  return (
    <div className="border-line min-h-row-compact text-label flex shrink-0 flex-wrap items-center gap-x-3 gap-y-0.5 border-b px-3 py-0.5">
      <h3 className="text-fg shrink-0 font-semibold">{title}</h3>
      {children}
    </div>
  )
}
