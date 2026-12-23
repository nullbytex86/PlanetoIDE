/** How activity cards present their kind and status. */
import type { ActivityStreamItem, ActivityStreamKind } from '@shared/types'
import {
  CircleAlert,
  CircleCheck,
  CircleDashed,
  FileDiff,
  ListTodo,
  LoaderCircle,
  MessageSquare,
  Sparkles,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { tr } from '../../i18n/tr'

export const KIND_ICONS: Readonly<Record<ActivityStreamKind, LucideIcon>> = {
  thought: Sparkles,
  plan: ListTodo,
  edit: FileDiff,
  tool: Wrench,
  result: MessageSquare,
}

export const STATUS: Readonly<
  Record<ActivityStreamItem['status'], { label: string; icon: LucideIcon; className: string }>
> = {
  pending: { label: tr('Pending'), icon: CircleDashed, className: 'text-fg-secondary' },
  active: { label: tr('Working'), icon: LoaderCircle, className: 'text-info motion-spin' },
  done: { label: tr('Done'), icon: CircleCheck, className: 'text-success' },
  failed: { label: tr('Failed'), icon: CircleAlert, className: 'text-error' },
}
