import type { LanguageId } from '@shared/types'
import { Braces, CodeXml, FileCode, FileText, Hash, type LucideIcon } from 'lucide-react'
import { cx } from '../../components/ui/cx'

const ICONS: Readonly<Record<LanguageId, { icon: LucideIcon; className: string }>> = {
  javascript: { icon: FileCode, className: 'text-accent-yellow' },
  typescript: { icon: FileCode, className: 'text-accent-yellow' },
  json: { icon: Braces, className: 'text-accent-orange' },
  css: { icon: Hash, className: 'text-accent-blue' },
  html: { icon: CodeXml, className: 'text-accent-cyan' },
  markdown: { icon: FileText, className: 'text-accent-purple-soft' },
  plaintext: { icon: FileText, className: 'text-fg-secondary' },
}

/** Decorative: the file name next to it carries the information. */
export function FileIcon({ languageId }: { readonly languageId: LanguageId }) {
  const { icon: Icon, className } = ICONS[languageId]
  return (
    <Icon
      aria-hidden="true"
      className={cx('size-icon-sm shrink-0', className)}
      strokeWidth={1.75}
    />
  )
}
