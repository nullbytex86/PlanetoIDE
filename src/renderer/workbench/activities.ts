import type { ActivityId, BottomTabId, HubSectionId } from '@shared/types'
import {
  Blocks,
  Brain,
  Bug,
  CheckSquare,
  CircleUserRound,
  Folder,
  FolderOpen,
  GitBranch,
  MessageSquare,
  Palette,
  Search,
  Settings,
  Sparkles,
  Wand2,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { tr } from '../i18n/tr'

interface Entry {
  readonly label: string
  readonly icon: LucideIcon
}

export const ACTIVITIES: Readonly<Record<ActivityId, Entry>> = {
  hub: { label: tr('Vibe & Project Hub'), icon: Sparkles },
  explorer: { label: tr('Explorer'), icon: Folder },
  search: { label: tr('Search'), icon: Search },
  'source-control': { label: tr('Source Control'), icon: GitBranch },
  tasks: { label: tr('To Do'), icon: CheckSquare },
  skills: { label: tr('Skills'), icon: Wand2 },
  debug: { label: tr('Run and Debug'), icon: Bug },
  extensions: { label: tr('Extensions'), icon: Blocks },
  account: { label: tr('Account'), icon: CircleUserRound },
  settings: { label: tr('Settings'), icon: Settings },
}

export const HUB_SECTIONS: Readonly<Record<HubSectionId, Entry & { readonly iconClass: string }>> =
  {
    prompts: { label: tr('Prompts'), icon: MessageSquare, iconClass: 'text-accent-yellow' },
    files: { label: tr('Files'), icon: FolderOpen, iconClass: 'text-accent-orange' },
    palettes: { label: tr('Palettes & Assets'), icon: Palette, iconClass: 'text-accent-orange' },
    memories: { label: tr('AI Memories'), icon: Brain, iconClass: 'text-accent-purple' },
    triggers: { label: tr('Triggers'), icon: Zap, iconClass: 'text-accent-yellow' },
  }

export const BOTTOM_TAB_LABELS: Readonly<Record<BottomTabId, string>> = {
  terminal: 'Terminal',
  problems: tr('Problems'),
  output: tr('Output'),
  'debug-console': tr('Debug Console'),
  'ai-logs': tr('AI Logs'),
}
