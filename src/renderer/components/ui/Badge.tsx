import { tr } from '../../i18n/tr'

interface BadgeProps {
  readonly kind: 'Demo' | 'Preview'
  readonly title?: string
}

/** Marks content that is not real (`Demo`) or not complete (`Preview`). */
export function Badge({ kind, title }: BadgeProps) {
  return (
    <span
      title={title}
      className="bg-accent-fill text-caption text-accent-purple-soft inline-flex h-4 shrink-0 items-center rounded-xs px-1.5 font-medium"
    >
      {tr(kind)}
    </span>
  )
}
