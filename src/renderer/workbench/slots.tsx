/**
 * The only place where features are plugged into the shell. To wire a feature, import its
 * component here and replace the placeholder; no other workbench file needs to change.
 *
 * Every slot must fill its parent (`h-full min-h-0`) and scroll internally. The shell provides
 * the frame, header and Error Boundary. Hidden and maximized regions stay mounted (`display:
 * none`), so component state survives, but measure sizes with a ResizeObserver.
 */
import type { ActivityId, BottomTabId, HubSectionId } from '@shared/types'
import type { ComponentType } from 'react'
import { AiAssistant } from '../features/ai'
import { FlowCanvas } from '../features/editor'
import { LivePreview } from '../features/preview'
import {
  BottomPanelContent,
  PrimarySidebarContent,
  RightSidebarContent,
  StatusBarItems,
} from './integration'

export interface PrimarySidebarContentProps {
  readonly activity: ActivityId
  /** Meaningful when `activity` is `hub`; the shell renders the hub list above this slot. */
  readonly hubSection: HubSectionId
}

export interface AiAssistantProps {
  /** The AI Focus mode is on. */
  readonly isFocused: boolean
  readonly onToggleFocus: () => void
  readonly onClose: () => void
}

export interface BottomPanelContentProps {
  readonly tab: BottomTabId
  /** `false` while another tab is selected or the panel is not on screen. */
  readonly active: boolean
}

export interface WorkbenchSlots {
  readonly PrimarySidebarContent: ComponentType<PrimarySidebarContentProps>
  /** Upper part of the right sidebar; the shell scrolls it. */
  readonly AiAssistant: ComponentType<AiAssistantProps>
  /** Body of the "Flow Canvas" panel. */
  readonly FlowCanvas: ComponentType
  /** Body of the "Integrated Live Vibe Preview" panel. */
  readonly LivePreview: ComponentType
  /** Body of the collapsible "Vibe Check & Tuning" section. */
  readonly RightSidebarContent: ComponentType
  /** One instance per visited tab; instances stay mounted. */
  readonly BottomPanelContent: ComponentType<BottomPanelContentProps>
  /** Right-hand side of the status bar (cursor, FPS, branch). */
  readonly StatusBarItems: ComponentType
}

export const slots: WorkbenchSlots = {
  PrimarySidebarContent,
  AiAssistant,
  FlowCanvas,
  LivePreview,
  RightSidebarContent,
  BottomPanelContent,
  StatusBarItems,
}
