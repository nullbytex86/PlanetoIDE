import type { DiagnosticSeverity } from '@shared/types'
import { CircleX, Info, Lightbulb, TriangleAlert, type LucideIcon } from 'lucide-react'
import { polishCount, tr } from '../../i18n/tr'

interface SeverityStyle {
  readonly label: string
  /** A different shape per severity, so that colour is never the only cue. */
  readonly icon: LucideIcon
  readonly className: string
}

export const SEVERITY: Readonly<Record<DiagnosticSeverity, SeverityStyle>> = {
  error: { label: tr('Error'), icon: CircleX, className: 'text-error' },
  warning: { label: tr('Warning'), icon: TriangleAlert, className: 'text-warning' },
  info: { label: tr('Info'), icon: Info, className: 'text-info' },
  hint: { label: tr('Hint'), icon: Lightbulb, className: 'text-fg-secondary' },
}

export function plural(count: number, noun: string): string {
  return polishCount(count, noun) ?? `${count} ${noun}${count === 1 ? '' : 's'}`
}
