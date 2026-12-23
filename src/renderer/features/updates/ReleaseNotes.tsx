import type { ReleaseNoteLine } from '@shared/updates'
import { tr } from '../../i18n/tr'

/** The changelog's category names, shown in the interface language. */
function heading(text: string): string {
  switch (text) {
    case 'Added':
      return tr('New features')
    case 'Fixed':
      return tr('Fixes')
    case 'Performance':
      return tr('Optimisations')
    case 'Changed':
      return tr('Changes')
    case 'Removed':
      return tr('Removed')
    case 'Security':
      return tr('Security')
    default:
      return text
  }
}

export function ReleaseNotes({ notes }: { readonly notes: readonly ReleaseNoteLine[] }) {
  if (notes.length === 0) {
    return <p className="text-label text-fg-secondary">{tr('This release has no change list.')}</p>
  }
  return (
    <div className="text-label text-fg-secondary flex flex-col gap-1 select-text">
      {notes.map((line, index) =>
        line.kind === 'heading' ? (
          <p key={index} className="text-fg mt-1.5 font-semibold first:mt-0">
            {heading(line.text)}
          </p>
        ) : line.kind === 'item' ? (
          <p key={index} className="flex items-start gap-1.5">
            <span
              aria-hidden="true"
              className="bg-accent-purple mt-1.5 size-1 shrink-0 rounded-full"
            />
            <span className="min-w-0">{line.text}</span>
          </p>
        ) : (
          <p key={index}>{line.text}</p>
        ),
      )}
    </div>
  )
}
