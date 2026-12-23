import type { SkillCategory } from '@shared/skills'
import {
  Atom,
  Blocks,
  BookOpenText,
  FlaskConical,
  Gamepad2,
  Gauge,
  Monitor,
  Palette,
  ScanSearch,
  Server,
  ShieldCheck,
  Wind,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { cx } from '../../components/ui/cx'

interface SkillVisual {
  readonly icon: LucideIcon
  readonly color: string
}

const CATEGORY_VISUALS: Record<SkillCategory, SkillVisual> = {
  Frontend: { icon: Monitor, color: 'text-accent-cyan' },
  Backend: { icon: Server, color: 'text-accent-blue' },
  'UI/UX': { icon: Palette, color: 'text-accent-pink' },
  Architecture: { icon: Blocks, color: 'text-accent-purple-soft' },
  Testing: { icon: FlaskConical, color: 'text-accent-green' },
  Security: { icon: ShieldCheck, color: 'text-accent-orange' },
  Refactoring: { icon: Wrench, color: 'text-accent-yellow' },
  Performance: { icon: Gauge, color: 'text-accent-yellow' },
  Documentation: { icon: BookOpenText, color: 'text-accent-blue' },
  'Game Development': { icon: Gamepad2, color: 'text-accent-pink' },
}

/** Built-in templates that have a more telling icon than their category. */
const TEMPLATE_VISUALS: Readonly<Record<string, SkillVisual>> = {
  'tpl-react-perf': { icon: Atom, color: 'text-accent-cyan' },
  'tpl-code-review': { icon: ScanSearch, color: 'text-accent-green' },
  'tpl-tailwind': { icon: Wind, color: 'text-accent-cyan' },
}

export interface SkillIconProps {
  /** A template keeps its id once installed, so both lists show the same icon. */
  readonly skillId: string
  readonly category: SkillCategory
}

/** Decorative tile shown next to a skill name. */
export function SkillIcon({ skillId, category }: SkillIconProps) {
  // The library is read from disk, so the category may be one this build does not know.
  const visual =
    TEMPLATE_VISUALS[skillId] ?? CATEGORY_VISUALS[category] ?? CATEGORY_VISUALS.Architecture
  const Icon = visual.icon

  return (
    <span
      aria-hidden="true"
      className={cx(
        'border-line bg-elevated flex size-8 shrink-0 items-center justify-center rounded-sm border',
        visual.color,
      )}
    >
      <Icon className="size-4" />
    </span>
  )
}
