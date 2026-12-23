/**
 * PlanetoIDE shared contracts v1.3 (UPDATE 1). FROZEN: change only through a CONTRACT CHANGE REQUEST.
 *
 * Must stay free of dependencies and of Node/DOM-only APIs: main, preload and renderer import it.
 * IPC channels live in `ipc-channels.ts`, preview URLs and validators in `preview-protocol.ts`,
 * workspace limits and path validators in `workspace-protocol.ts`. The developer tools (terminal,
 * search, Git, language service) keep their types, limits and channels in a file per domain.
 */
import type { PlanetoAiApi } from './ai'
import type { PlanetoDiscordApi } from './discord'
import type { PlanetoGitApi } from './git'
import type { PlanetoLanguageApi } from './language'
import type { PlanetoMapApi } from './map'
import type { PlanetoMusicApi } from './music'
import type { PlanetoSearchApi } from './search'
import type { PlanetoSkillsApi } from './skills'
import type { PlanetoTasksApi } from './tasks'
import type { PlanetoTerminalApi } from './terminal'
import type { PlanetoUpdatesApi } from './updates'
import type { PlanetoSystemApi } from './app'

// ---------------------------------------------------------------------------
// Results and errors
// ---------------------------------------------------------------------------

export type OperationErrorCode =
  | 'INVALID_ARGUMENT'
  | 'UNAUTHORIZED_SENDER'
  | 'NOT_FOUND'
  /** The feature does not exist in this environment or phase (e.g. a mocked service). */
  | 'NOT_AVAILABLE'
  | 'CANCELLED'
  /** The target name is already taken. */
  | 'ALREADY_EXISTS'
  /** Over `WORKSPACE_LIMITS.fileBytes`. */
  | 'TOO_LARGE'
  /** Binary, or text that is not valid UTF-8. */
  | 'UNSUPPORTED_CONTENT'
  | 'PERMISSION_DENIED'
  /** The request names a workspace that is no longer the open one. */
  | 'STALE_WORKSPACE'
  | 'IO_ERROR'
  | 'INTERNAL'

export interface OperationError {
  readonly code: OperationErrorCode
  /** Safe to show in the UI: no stack traces, secrets or absolute paths. */
  readonly message: string
}

/** Expected failures are returned as `ok: false`, never thrown. */
export type OperationResult<T = undefined> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: OperationError }

export type Unsubscribe = () => void

// ---------------------------------------------------------------------------
// Data origin and service availability
// ---------------------------------------------------------------------------

/** `demo` data is hard-coded and must be labelled "Demo" in the UI. */
export type DataSource = 'demo' | 'live'

/**
 * - `available`: real implementation.
 * - `demo`: canned data only; UI shows a "Demo" badge.
 * - `preview`: real but incomplete; UI shows a "Preview" badge.
 * - `unavailable`: nothing to show; UI explains why using `reason`.
 */
export type ServiceAvailability =
  | { readonly state: 'available' }
  | { readonly state: 'demo' | 'preview' | 'unavailable'; readonly reason: string }

// ---------------------------------------------------------------------------
// Workbench identifiers
// ---------------------------------------------------------------------------

/** Upper group of the activity bar, in display order. */
export const MAIN_ACTIVITY_IDS = [
  'explorer',
  'search',
  'source-control',
  'tasks',
  'skills',
  'debug',
  'extensions',
  'hub',
] as const

/** Bottom group of the activity bar, in display order. */
export const FOOTER_ACTIVITY_IDS = ['account', 'settings'] as const

export type ActivityId = (typeof MAIN_ACTIVITY_IDS)[number] | (typeof FOOTER_ACTIVITY_IDS)[number]

/** Entries of the "Vibe & Project Hub" list, in display order. */
export const HUB_SECTION_IDS = ['prompts', 'files', 'palettes', 'memories', 'triggers'] as const
export type HubSectionId = (typeof HUB_SECTION_IDS)[number]

export const BOTTOM_TAB_IDS = [
  'terminal',
  'problems',
  'output',
  'debug-console',
  'ai-logs',
] as const
export type BottomTabId = (typeof BOTTOM_TAB_IDS)[number]

/** Every workbench region with its own Error Boundary. */
export type PanelId = 'primarySidebar' | 'rightSidebar' | 'bottomPanel' | 'editor' | 'preview'

/** Panels the user can hide. */
export type HideablePanelId = Extract<
  PanelId,
  'primarySidebar' | 'rightSidebar' | 'bottomPanel' | 'preview'
>

/** `aiFocus` is the right sidebar's width in the AI Focus mode. */
export type ResizablePanelId = HideablePanelId | 'aiFocus'

export type MaximizablePanelId = Extract<PanelId, 'editor' | 'preview' | 'bottomPanel'>

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

export interface PanelSizeLimits {
  /** `px`: CSS pixels. `fraction`: share (0-1) of the combined editor + preview width. */
  readonly unit: 'px' | 'fraction'
  readonly min: number
  readonly max: number
}

/** Sidebars and preview are sized by width, the bottom panel by height. */
export const PANEL_SIZE_LIMITS = {
  primarySidebar: { unit: 'px', min: 200, max: 480 },
  rightSidebar: { unit: 'px', min: 280, max: 640 },
  aiFocus: { unit: 'px', min: 360, max: 960 },
  bottomPanel: { unit: 'px', min: 96, max: 720 },
  preview: { unit: 'fraction', min: 0.2, max: 0.8 },
} as const satisfies Record<ResizablePanelId, PanelSizeLimits>

/** In display order. The current mode is derived from `LayoutConfig`, never stored (D-043). */
export const LAYOUT_MODES = ['split', 'code', 'preview', 'ai', 'zen', 'custom'] as const
export type LayoutMode = (typeof LAYOUT_MODES)[number]

/** Units per `PANEL_SIZE_LIMITS`. `null`: automatic, derived from the window size. */
export type PanelSizes = Readonly<Record<ResizablePanelId, number | null>>

export interface LayoutArrangement {
  /** Kept while a panel is hidden or another one is maximized. */
  readonly sizes: PanelSizes
  readonly visible: Readonly<Record<HideablePanelId, boolean>>
  /** Fills the central area; restoring returns to `sizes` and `visible` unchanged. */
  readonly maximized: MaximizablePanelId | null
}

/** Bump when `LayoutConfig` changes shape. Version 1 is migrated, any other one is discarded. */
export const LAYOUT_VERSION = 2

/** Serializable layout, persisted by the renderer in localStorage (D-004). */
export interface LayoutConfig extends LayoutArrangement {
  readonly version: typeof LAYOUT_VERSION
  readonly activeActivity: ActivityId
  readonly activeBottomTab: BottomTabId
  /** Hides everything but the editor without changing the arrangement. */
  readonly zen: boolean
  /** Saved by the user; `null` until then. */
  readonly customLayout: LayoutArrangement | null
  /** "Vibe Check & Tuning". `null`: open when the window is at least 900 px high. */
  readonly tuningOpen: boolean | null
}

export const DEFAULT_LAYOUT: LayoutConfig = {
  version: LAYOUT_VERSION,
  sizes: {
    primarySidebar: null,
    rightSidebar: null,
    aiFocus: null,
    bottomPanel: null,
    preview: null,
  },
  visible: { primarySidebar: true, rightSidebar: true, bottomPanel: false, preview: false },
  maximized: null,
  activeActivity: 'explorer',
  activeBottomTab: 'terminal',
  zen: false,
  customLayout: null,
  tuningOpen: null,
}

// ---------------------------------------------------------------------------
// Documents, project and workspace
// ---------------------------------------------------------------------------

/** Values are valid Monaco language ids. */
export type LanguageId =
  'javascript' | 'typescript' | 'json' | 'css' | 'html' | 'markdown' | 'plaintext'

/** Path relative to the project root, `/` separated, no leading slash. Unique within a project. */
export type WorkspacePath = string

/** 1-based, as in Monaco. */
export interface TextPosition {
  readonly line: number
  readonly column: number
}

/** `end` is exclusive. */
export interface TextRange {
  readonly start: TextPosition
  readonly end: TextPosition
}

export type EndOfLine = 'lf' | 'crlf'

/** Opaque token of a file's exact bytes, issued by main. Compare for equality only. */
export type FileVersion = string

/**
 * How an open document relates to its file.
 * In sync: `diskVersion === baseVersion`. Changed outside the IDE: they differ. Deleted: `null`.
 */
export interface DocumentDiskState {
  /** Version the document was last read from or saved as. */
  readonly baseVersion: FileVersion
  /** Last version seen on disk; `null` when the file is gone. */
  readonly diskVersion: FileVersion | null
  readonly eol: EndOfLine
  readonly hasBom: boolean
  /** The file mixes line endings; saving converts all of them to `eol`. */
  readonly hasMixedEol: boolean
}

/** An open document, identified by its `path`. */
export interface EditorDocument {
  readonly path: WorkspacePath
  readonly name: string
  readonly languageId: LanguageId
  /** Always LF, without a BOM. */
  readonly content: string
  /** `content` differs from the last read or saved content. */
  readonly isDirty: boolean
  readonly isReadOnly: boolean
  readonly source: DataSource
  /** Present exactly when `source` is `live`. */
  readonly disk?: DocumentDiskState
}

export interface FileNode {
  readonly kind: 'file'
  readonly path: WorkspacePath
  readonly name: string
  /** `null` when the file cannot be opened as text (e.g. audio). */
  readonly languageId: LanguageId | null
}

export interface DirectoryNode {
  readonly kind: 'directory'
  readonly path: WorkspacePath
  readonly name: string
  /** Empty until loaded. */
  readonly children: readonly FileTreeNode[]
  /** Folders of a live project load lazily. Absent means `loaded`. */
  readonly loadState?: 'unloaded' | 'loading' | 'loaded' | 'error'
  /** `true` when the folder has more entries than `WORKSPACE_LIMITS.directoryEntries`. */
  readonly isTruncated?: boolean
}

export type FileTreeNode = FileNode | DirectoryNode

export interface ProjectInfo {
  /** For a live project: the workspace id, new every time a folder is opened. */
  readonly id: string
  readonly name: string
  readonly source: DataSource
}

export interface WorkspaceState {
  readonly project: ProjectInfo | null
  readonly tree: readonly FileTreeNode[]
  readonly expandedPaths: readonly WorkspacePath[]
  readonly selectedPath: WorkspacePath | null
  /** In tab order. */
  readonly openDocuments: readonly EditorDocument[]
  readonly activeDocumentPath: WorkspacePath | null
  /** Cursor in the active document, shown in the status bar. */
  readonly cursor: TextPosition | null
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export const APP_LOCALES = ['en', 'pl'] as const
export type AppLocale = (typeof APP_LOCALES)[number]

export const ACCENT_COLORS = ['purple', 'blue', 'cyan', 'pink', 'green'] as const
export type AccentColor = (typeof ACCENT_COLORS)[number]

export const UI_DENSITIES = ['comfortable', 'compact'] as const
export type UiDensity = (typeof UI_DENSITIES)[number]

export interface AppSettings {
  readonly general: {
    readonly language: AppLocale
    readonly autoSave: boolean
    readonly restoreSession: boolean
  }
  readonly appearance: {
    readonly theme: 'planeto-dark'
    /** `system` follows `prefers-reduced-motion`. */
    readonly reducedMotion: 'system' | 'on' | 'off'
    readonly accent: AccentColor
    readonly density: UiDensity
    readonly glowIntensity: number
  }
  readonly editor: {
    readonly fontSize: number
    readonly tabSize: number
    readonly wordWrap: boolean
    readonly minimap: boolean
    readonly lineNumbers: boolean
    readonly fontLigatures: boolean
  }
  readonly music: {
    readonly docked: boolean
    readonly volume: number
  }
  /** Discord Rich Presence. Off until the user turns it on; each item can be hidden. */
  readonly discord: {
    readonly enabled: boolean
    readonly showProject: boolean
    readonly showFile: boolean
    readonly showLanguage: boolean
    readonly showActivity: boolean
    readonly showElapsed: boolean
    readonly showAiModel: boolean
    readonly showRepository: boolean
  }
}

export const DEFAULT_SETTINGS: AppSettings = {
  general: { language: 'en', autoSave: false, restoreSession: true },
  appearance: {
    theme: 'planeto-dark',
    reducedMotion: 'system',
    accent: 'purple',
    density: 'comfortable',
    glowIntensity: 1,
  },
  editor: {
    fontSize: 14,
    tabSize: 2,
    wordWrap: false,
    minimap: true,
    lineNumbers: true,
    fontLigatures: true,
  },
  music: { docked: false, volume: 0.7 },
  discord: {
    enabled: false,
    showProject: true,
    showFile: true,
    showLanguage: true,
    showActivity: true,
    showElapsed: true,
    showAiModel: true,
    showRepository: true,
  },
}

// ---------------------------------------------------------------------------
// Live Preview: viewport and Quick Tweaks
// ---------------------------------------------------------------------------

export type ViewportPresetId = 'responsive' | 'desktop' | 'tablet' | 'mobile'

export interface ViewportPreset {
  readonly label: string
  /** CSS pixels; `null` fills the panel. */
  readonly size: { readonly width: number; readonly height: number } | null
}

export const VIEWPORT_PRESETS: Readonly<Record<ViewportPresetId, ViewportPreset>> = {
  responsive: { label: 'Responsive', size: null },
  desktop: { label: 'Desktop', size: { width: 1280, height: 720 } },
  tablet: { label: 'Tablet', size: { width: 768, height: 1024 } },
  mobile: { label: 'Mobile', size: { width: 390, height: 844 } },
}

/** In display order. */
export const TWEAK_IDS = [
  'speed',
  'friction',
  'complexity',
  'particleCount',
  'glowIntensity',
] as const
export type TweakId = (typeof TWEAK_IDS)[number]

export interface TweakDefinition {
  readonly label: string
  readonly min: number
  readonly max: number
  readonly step: number
  readonly default: number
}

export const TWEAK_DEFINITIONS: Readonly<Record<TweakId, TweakDefinition>> = {
  /** Time scale: 1 = normal, 0 = frozen motion while still rendering. */
  speed: { label: 'Speed', min: 0, max: 3, step: 0.05, default: 1 },
  /** Damping: share of particle velocity lost per 1/60 s. Also the editor's `damping` widget. */
  friction: { label: 'Friction', min: 0, max: 0.2, step: 0.005, default: 0.05 },
  /** Number of orbits. */
  complexity: { label: 'Complexity', min: 1, max: 8, step: 1, default: 4 },
  /** Total number of particles. */
  particleCount: { label: 'Particle Count', min: 0, max: 2000, step: 50, default: 400 },
  /** 0 = no glow, 1 = maximum. */
  glowIntensity: { label: 'Glow Intensity', min: 0, max: 1, step: 0.05, default: 0.6 },
}

export type TweakValues = Readonly<Record<TweakId, number>>

export const DEFAULT_TWEAKS: TweakValues = {
  speed: TWEAK_DEFINITIONS.speed.default,
  friction: TWEAK_DEFINITIONS.friction.default,
  complexity: TWEAK_DEFINITIONS.complexity.default,
  particleCount: TWEAK_DEFINITIONS.particleCount.default,
  glowIntensity: TWEAK_DEFINITIONS.glowIntensity.default,
}

export type PreviewStatus = 'loading' | 'running' | 'paused' | 'error'

/** Host-side state of the Live Preview. */
export interface PreviewState {
  /** New for every iframe mount; messages carrying another id are ignored. */
  readonly instanceId: string
  readonly status: PreviewStatus
  /** Last measured value; `null` unless `status` is `running` and a sample has arrived. */
  readonly fps: number | null
  readonly errorMessage: string | null
  readonly tweaks: TweakValues
  readonly viewport: ViewportPresetId
}

// ---------------------------------------------------------------------------
// Live Preview: postMessage protocol
// ---------------------------------------------------------------------------

export const PREVIEW_PROTOCOL = 'planeto-preview'
export const PREVIEW_PROTOCOL_VERSION = 1

interface PreviewMessageBase {
  readonly protocol: typeof PREVIEW_PROTOCOL
  readonly version: typeof PREVIEW_PROTOCOL_VERSION
  readonly instanceId: string
}

/**
 * Complete, idempotent configuration. The host sends it after `ready` and after every change;
 * the preview does not start before the first one.
 */
export interface PreviewConfigureMessage extends PreviewMessageBase {
  readonly type: 'configure'
  readonly running: boolean
  /** Already resolved from `AppSettings` and the system preference. */
  readonly reducedMotion: boolean
  readonly tweaks: TweakValues
}

/** Restarts the simulation from its initial state, keeping the last configuration. */
export interface PreviewResetMessage extends PreviewMessageBase {
  readonly type: 'reset'
}

export type HostToPreviewMessage = PreviewConfigureMessage | PreviewResetMessage

/** Sent once, when the preview can receive messages. */
export interface PreviewReadyMessage extends PreviewMessageBase {
  readonly type: 'ready'
}

/** Measured frame rate, about once per second and only while running. */
export interface PreviewFpsMessage extends PreviewMessageBase {
  readonly type: 'fps'
  readonly fps: number
}

/** Acknowledges every `configure` and `reset` with the state actually in effect. */
export interface PreviewStateMessage extends PreviewMessageBase {
  readonly type: 'state'
  readonly status: Extract<PreviewStatus, 'running' | 'paused'>
}

/** The preview hit an error and stopped rendering. */
export interface PreviewErrorMessage extends PreviewMessageBase {
  readonly type: 'error'
  /** Untrusted: render as plain text only. */
  readonly message: string
}

export type PreviewToHostMessage =
  PreviewReadyMessage | PreviewFpsMessage | PreviewStateMessage | PreviewErrorMessage

// ---------------------------------------------------------------------------
// Service interfaces (mock and real implementations are interchangeable)
// ---------------------------------------------------------------------------

export interface PlanetoService {
  readonly availability: ServiceAvailability
}

export interface WorkspaceService extends PlanetoService {
  getProject(): Promise<OperationResult<ProjectInfo>>
  getTree(): Promise<OperationResult<readonly FileTreeNode[]>>
  readDocument(path: WorkspacePath): Promise<OperationResult<EditorDocument>>
}

export type LogLevel = 'info' | 'success' | 'warning' | 'error' | 'tip'

/** A line in the Co-Pilot Logs and Output tabs. */
export interface LogEntry {
  readonly id: string
  readonly level: LogLevel
  readonly text: string
  /** Epoch milliseconds. */
  readonly timestamp: number
  readonly source: DataSource
}

export interface TerminalSession {
  readonly id: string
  readonly title: string
}

export interface TerminalSize {
  readonly cols: number
  readonly rows: number
}

export interface TerminalService extends PlanetoService {
  createSession(size: TerminalSize): Promise<OperationResult<TerminalSession>>
  write(sessionId: string, data: string): Promise<OperationResult>
  resize(sessionId: string, size: TerminalSize): Promise<OperationResult>
  closeSession(sessionId: string): Promise<OperationResult>
  onData(sessionId: string, listener: (data: string) => void): Unsubscribe
  onExit(sessionId: string, listener: (exitCode: number) => void): Unsubscribe
}

export type GitChangeKind =
  'added' | 'modified' | 'deleted' | 'renamed' | 'untracked' | 'conflicted'

export interface GitFileChange {
  readonly path: WorkspacePath
  readonly kind: GitChangeKind
  /** A file changed both in the index and on disk is listed twice, once per value. */
  readonly staged: boolean
  /** Previous path; present only when `kind` is `renamed`. */
  readonly originalPath?: WorkspacePath
}

export interface GitStatus {
  /** `null` when HEAD is detached. */
  readonly branch: string | null
  readonly ahead: number
  readonly behind: number
  readonly changes: readonly GitFileChange[]
}

export interface GitService extends PlanetoService {
  getStatus(): Promise<OperationResult<GitStatus>>
  onStatusChange(listener: (status: GitStatus) => void): Unsubscribe
}

export type DiagnosticSeverity = 'error' | 'warning' | 'info' | 'hint'

export interface Diagnostic {
  readonly path: WorkspacePath
  readonly range: TextRange
  readonly severity: DiagnosticSeverity
  readonly message: string
  /** Tool that produced it, e.g. `typescript`. */
  readonly origin: string
}

export interface LanguageService extends PlanetoService {
  /** Diagnostics of the whole project. */
  getDiagnostics(): Promise<OperationResult<readonly Diagnostic[]>>
  onDiagnosticsChange(listener: (diagnostics: readonly Diagnostic[]) => void): Unsubscribe
}

// ---------------------------------------------------------------------------
// Planeto AI. Credentials never appear in these types: they stay in main (PHASE 5).
// ---------------------------------------------------------------------------

export interface AiModel {
  /** Unique within its provider. */
  readonly id: string
  readonly label: string
}

export interface AiMessage {
  readonly role: 'user' | 'assistant'
  readonly content: string
}

export interface AiRequest {
  readonly modelId: string
  readonly messages: readonly AiMessage[]
}

export type ActivityStreamKind = 'thought' | 'plan' | 'edit' | 'tool' | 'result'

/** A card in the "AI Co-Pilot / Thought Stream". */
export interface ActivityStreamItem {
  readonly id: string
  readonly kind: ActivityStreamKind
  readonly status: 'pending' | 'active' | 'done' | 'failed'
  readonly title: string
  readonly body: string
  /** Epoch milliseconds. */
  readonly timestamp: number
  readonly source: DataSource
}

/** Every stream ends with exactly one `done` or `error`, unless aborted by the caller. */
export type AiStreamEvent =
  | { readonly type: 'text'; readonly text: string }
  /** Adds the item, or replaces the one with the same `id`. */
  | { readonly type: 'activity'; readonly item: ActivityStreamItem }
  | { readonly type: 'done' }
  | { readonly type: 'error'; readonly error: OperationError }

export interface AiProvider extends PlanetoService {
  readonly id: string
  readonly label: string
  listModels(): Promise<OperationResult<readonly AiModel[]>>
  /** After `signal` aborts, iteration ends without throwing. */
  stream(request: AiRequest, signal: AbortSignal): AsyncIterable<AiStreamEvent>
}

export interface PromptHistoryEntry {
  readonly id: string
  readonly text: string
  /** Epoch milliseconds. */
  readonly timestamp: number
}

// ---------------------------------------------------------------------------
// window.planeto (exposed by the preload script)
// ---------------------------------------------------------------------------

export interface AppInfo {
  readonly name: string
  readonly version: string
  /** `process.platform` of the main process. */
  readonly platform: string
  readonly isPackaged: boolean
  readonly versions: {
    readonly electron: string
    readonly chrome: string
    readonly node: string
  }
}

export const CLIPBOARD_COMMANDS = ['cut', 'copy', 'paste'] as const
export type ClipboardCommand = (typeof CLIPBOARD_COMMANDS)[number]

export const ZOOM_ACTIONS = ['in', 'out', 'reset'] as const
export type ZoomAction = (typeof ZOOM_ACTIONS)[number]

export interface PlanetoWindowApi {
  minimize(): Promise<OperationResult>
  /** The resulting state is reported through `onMaximizedChange`. */
  toggleMaximize(): Promise<OperationResult>
  /** With unsaved files, main asks the user first; `ok` does not mean the window has closed. */
  close(): Promise<OperationResult>
  isMaximized(): Promise<OperationResult<boolean>>
  /** The listener receives only the boolean, never the Electron event. */
  onMaximizedChange(listener: (isMaximized: boolean) => void): Unsubscribe
  /** Number of dirty live documents. Main guards closing the window while it is above zero. */
  setUnsavedCount(count: number): Promise<OperationResult>
  /** The user chose "Save All" while closing. Save, then answer with `finishClose`. */
  onSaveAllRequested(listener: (requestId: number) => void): Unsubscribe
  /** Main closes the window only if `allSaved` and the last unsaved count is zero. */
  finishClose(requestId: number, allSaved: boolean): Promise<OperationResult>
  /**
   * Acts on the focused element, like the keyboard shortcut. Returns no clipboard content. Main
   * refuses without window focus or recent user input, and while the preview has the focus.
   */
  runClipboardCommand(command: ClipboardCommand): Promise<OperationResult>
  /** `NOT_AVAILABLE` in a packaged app. */
  toggleDevTools(): Promise<OperationResult>
  /** Adjusts the whole UI zoom level (`[-3, 4]` in 0.5 steps) and returns the new level. */
  zoom(action: ZoomAction): Promise<OperationResult<number>>
}

// Workspace on disk. The renderer never sends or receives an absolute path. `workspaceId` is
// `ProjectInfo.id`; any other than the open one is answered with `STALE_WORKSPACE`.

/** Persisted by main per folder. Paths that no longer exist are the renderer's to skip. */
export interface WorkspaceSession {
  readonly expandedPaths: readonly WorkspacePath[]
  /** In tab order. */
  readonly openPaths: readonly WorkspacePath[]
  readonly activePath: WorkspacePath | null
}

export interface OpenedWorkspace {
  readonly project: ProjectInfo
  readonly session: WorkspaceSession
}

export interface RecentFolder {
  /** Opaque; main maps it to the folder. */
  readonly id: string
  readonly name: string
  /** Name of the containing folder, to tell equal names apart. Not a path. */
  readonly parentName: string
}

export interface DirectoryEntry {
  readonly name: string
  readonly kind: 'file' | 'directory'
  /** Symbolic link or junction. Listed, but never followed: operations on it are refused. */
  readonly isLink: boolean
}

export interface DirectoryListing {
  /** Folders first, then by name. */
  readonly entries: readonly DirectoryEntry[]
  readonly isTruncated: boolean
}

export interface TextFile {
  /** Always LF, without a BOM. */
  readonly content: string
  readonly version: FileVersion
  /** The prevailing one when `hasMixedEol`. */
  readonly eol: EndOfLine
  readonly hasBom: boolean
  readonly hasMixedEol: boolean
  readonly isReadOnly: boolean
}

export interface WriteFileRequest {
  readonly path: WorkspacePath
  /** LF only, no BOM; main applies `eol` and `hasBom`. */
  readonly content: string
  readonly eol: EndOfLine
  readonly hasBom: boolean
  /** The write happens only if the file still has this version; `null`: only if it is missing. */
  readonly expectedVersion: FileVersion | null
}

/** A conflict is an expected outcome, not an error: nothing was written. */
export type WriteFileOutcome =
  | { readonly status: 'saved'; readonly version: FileVersion }
  /** To overwrite after asking the user, write again expecting `diskVersion`. */
  | { readonly status: 'conflict'; readonly diskVersion: FileVersion | null }

export type WorkspaceChange =
  /** Files or folders that were created, changed or removed, also by the IDE itself. */
  | {
      readonly type: 'changed'
      readonly workspaceId: string
      readonly paths: readonly WorkspacePath[]
    }
  /** Too many or lost changes: refresh everything that is loaded. */
  | { readonly type: 'overflow'; readonly workspaceId: string }
  /** The folder disappeared or can no longer be watched. */
  | { readonly type: 'unavailable'; readonly workspaceId: string }

export type UnsavedChoice = 'save' | 'discard' | 'cancel'

export interface PickedSavePath {
  readonly path: WorkspacePath
  /** For `WriteFileRequest.expectedVersion`; `null` when the file does not exist. */
  readonly existingVersion: FileVersion | null
}

export interface PlanetoWorkspaceApi {
  /** Native folder dialog. `CANCELLED` leaves the open folder unchanged. */
  openFolder(): Promise<OperationResult<OpenedWorkspace>>
  /**
   * Native dialog: the user picks a location and name; main creates the folder and opens it.
   * Never replaces an existing folder (`ALREADY_EXISTS`).
   */
  createProject(): Promise<OperationResult<OpenedWorkspace>>
  openRecent(recentId: string): Promise<OperationResult<OpenedWorkspace>>
  /** The folder open now, otherwise the last one; `null` when there is none. */
  restore(): Promise<OperationResult<OpenedWorkspace | null>>
  /** Closes the folder; the next start does not restore it. */
  closeFolder(workspaceId: string): Promise<OperationResult>
  /** Most recent first. */
  getRecentFolders(): Promise<OperationResult<readonly RecentFolder[]>>
  saveSession(workspaceId: string, session: WorkspaceSession): Promise<OperationResult>
  /** Native "Save / Don't Save / Cancel" question; without an open folder "Save" is not offered. */
  confirmUnsaved(count: number): Promise<OperationResult<UnsavedChoice>>

  /** Native dialog, starts in the project. A file outside it is `INVALID_ARGUMENT`. */
  pickFile(workspaceId: string): Promise<OperationResult<WorkspacePath>>
  /**
   * Native dialog that asks before replacing. Writes nothing. A location outside the project is
   * `INVALID_ARGUMENT`.
   */
  pickSavePath(
    workspaceId: string,
    suggestedPath: WorkspacePath,
  ): Promise<OperationResult<PickedSavePath>>

  /** Direct children only. `''` is the project root. */
  listDirectory(
    workspaceId: string,
    path: WorkspacePath,
  ): Promise<OperationResult<DirectoryListing>>
  readFile(workspaceId: string, path: WorkspacePath): Promise<OperationResult<TextFile>>
  writeFile(
    workspaceId: string,
    request: WriteFileRequest,
  ): Promise<OperationResult<WriteFileOutcome>>
  /** Creates an empty file; the containing folder must exist. */
  createFile(workspaceId: string, path: WorkspacePath): Promise<OperationResult>
  createDirectory(workspaceId: string, path: WorkspacePath): Promise<OperationResult>
  /** Renames in place and returns the new path. Never replaces an existing entry. */
  renameEntry(
    workspaceId: string,
    path: WorkspacePath,
    newName: string,
  ): Promise<OperationResult<WorkspacePath>>
  /** Main asks for confirmation (`CANCELLED` if declined), then moves to the Recycle Bin. */
  trashEntry(workspaceId: string, path: WorkspacePath): Promise<OperationResult>
  onChange(listener: (change: WorkspaceChange) => void): Unsubscribe
}

export interface PlanetoPreviewApi {
  /** Opens the bundled demo outside the IDE. Main alone decides what is opened. */
  openDemoExternal(): Promise<OperationResult>
}

export interface PlanetoAppApi {
  getInfo(): Promise<OperationResult<AppInfo>>
}

export interface PlanetoApi {
  readonly window: PlanetoWindowApi
  readonly workspace: PlanetoWorkspaceApi
  readonly preview: PlanetoPreviewApi
  readonly app: PlanetoAppApi
  // Developer tools (v1.2). Absent: not provided here (browser fallback), the UI shows its Demo.
  readonly terminal?: PlanetoTerminalApi
  readonly search?: PlanetoSearchApi
  readonly git?: PlanetoGitApi
  readonly language?: PlanetoLanguageApi
  readonly map?: PlanetoMapApi
  readonly ai?: PlanetoAiApi
  readonly tasks?: PlanetoTasksApi
  readonly skills?: PlanetoSkillsApi
  readonly music?: PlanetoMusicApi
  readonly updates?: PlanetoUpdatesApi
  readonly system?: PlanetoSystemApi
  readonly discord?: PlanetoDiscordApi
}

declare global {
  interface Window {
    /** `undefined` in the browser fallback (no Electron). */
    readonly planeto?: PlanetoApi
  }
}
