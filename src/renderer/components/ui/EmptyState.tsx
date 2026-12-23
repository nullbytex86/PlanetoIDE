import type { LucideIcon } from 'lucide-react'

interface EmptyStateProps {
  readonly icon: LucideIcon
  readonly title: string
  readonly description: string
}

export function EmptyState({ icon: Icon, title, description }: EmptyStateProps) {
  return (
    <div className="flex h-full min-h-0 w-full flex-col items-center justify-center gap-1 overflow-auto p-3 text-center">
      <Icon aria-hidden="true" className="size-icon-lg text-fg-muted shrink-0" strokeWidth={1.75} />
      <p className="text-body text-fg font-medium">{title}</p>
      <p className="text-label text-fg-secondary">{description}</p>
    </div>
  )
}
