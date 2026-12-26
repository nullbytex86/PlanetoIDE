/**
 * The open folder as a mobile app (Expo): which phones it is made for, and the commands that test it
 * live and build it. They run in a terminal of the folder, where the QR code and questions appear.
 */
import {
  MOBILE_PREVIEW_ORIGIN,
  MOBILE_PREVIEW_PORT,
  mobilePlatformsOf,
  type MobilePlatform,
} from '@shared/mobile'
import { create } from 'zustand'
import { tr } from '../i18n/tr'
import { planeto } from '../services/planeto'
import { useLayoutStore } from './layoutStore'
import { useTerminalStore } from './terminalStore'
import { useWorkspaceStore } from './workspaceStore'

export type MobileAction = 'preview' | 'phone' | 'android' | 'buildApk' | 'buildIos'

export interface MobileActionInfo {
  /** English source text for `tr`. */
  readonly title: string
  readonly command: string
  /** Runs before `command`. */
  readonly setup?: string
  /** `null`: for either platform. */
  readonly platform: MobilePlatform | null
}

export const MOBILE_ACTIONS: Readonly<Record<MobileAction, MobileActionInfo>> = {
  preview: {
    title: 'Show Phone Preview',
    // Picks the versions that fit the Expo SDK of the project; does nothing when they are there.
    setup: 'npx expo install react-dom react-native-web @expo/metro-runtime',
    command: `npx expo start --go --port ${MOBILE_PREVIEW_PORT}`,
    platform: null,
  },
  phone: { title: 'Test on Phone (QR Code)', command: 'npx expo start --go', platform: null },
  android: {
    title: 'Run in Android Emulator',
    command: 'npx expo start --android',
    platform: 'android',
  },
  buildApk: {
    title: 'Build Android APK',
    command: 'npx eas-cli@latest build --platform android --profile preview',
    platform: 'android',
  },
  buildIos: {
    title: 'Build for iPhone',
    command: 'npx eas-cli@latest build --platform ios --profile preview',
    platform: 'ios',
  },
}

interface MobileState {
  /** Empty when the open folder is not a mobile app. */
  readonly platforms: readonly MobilePlatform[]
  /** The folder whose phone preview was started; `null` when none. */
  readonly previewFor: string | null
  /** The terminal that runs the server of the phone preview. */
  readonly serverSession: string | null
  /** Starts the server of the phone preview; only for an explicit user action. */
  startPreview(): Promise<void>
  /** Closes the terminal of the server too, which frees its port. */
  stopPreview(): void
  /** Reads the files of the open folder again. */
  detect(): Promise<void>
  /** Opens a new terminal and runs the action in it; only for an explicit user action. */
  run(action: MobileAction): Promise<void>
}

const liveId = (): string | null => {
  const project = useWorkspaceStore.getState().project
  return project?.source === 'live' ? project.id : null
}

/** Whether something answers on the port of the phone preview. */
export async function previewServerAnswers(): Promise<boolean> {
  try {
    await fetch(MOBILE_PREVIEW_ORIGIN, { mode: 'no-cors', cache: 'no-store' })
    return true
  } catch {
    return false
  }
}

async function readText(workspaceId: string, path: string): Promise<string | null> {
  const result = await planeto.workspace.readFile(workspaceId, path)
  return result.ok ? result.value.content : null
}

export const useMobileStore = create<MobileState>()((set, get) => ({
  platforms: [],
  previewFor: null,
  serverSession: null,

  startPreview: async () => {
    const id = liveId()
    if (id === null) return
    // A server left by another app would be shown as this one.
    if (await previewServerAnswers()) {
      const notice = tr(
        'Port {0} is already in use. Close the terminal of the other preview and try again.',
        MOBILE_PREVIEW_PORT,
      )
      useWorkspaceStore.setState({ notice })
      return
    }
    set({ previewFor: id })
    await get().run('preview')
  },

  stopPreview: () => {
    const { serverSession } = get()
    set({ previewFor: null, serverSession: null })
    // A server left running would keep the port, and the preview could not be started again.
    if (serverSession !== null) useTerminalStore.getState().closeSession(serverSession)
  },

  detect: async () => {
    const id = liveId()
    if (id === null) return set({ platforms: [] })
    const manifest = await readText(id, 'package.json')
    const platforms =
      manifest === null ? [] : mobilePlatformsOf(manifest, await readText(id, 'app.json'))
    // Another folder may have been opened meanwhile.
    if (liveId() === id) set({ platforms })
  },

  run: async (action) => {
    const terminal = useTerminalStore.getState
    // Profiles first, as in "New Terminal".
    await terminal().start()
    useLayoutStore.getState().showBottomTab('terminal')
    // `cmd` runs `npm` even where PowerShell blocks scripts, its default on Windows.
    const cmd = terminal().profiles.find((profile) => profile.id === 'cmd')
    const session = await terminal().createSession(cmd?.id)
    if (session === null) {
      const notice = terminal().errorMessage ?? tr('No terminal is open')
      useWorkspaceStore.setState({ notice })
      // Nothing was started, so there is nothing to wait for.
      if (action === 'preview') set({ previewFor: null })
      return
    }
    if (action === 'preview') {
      // Stopped while the terminal was opening.
      if (get().previewFor === null) return terminal().closeSession(session)
      set({ serverSession: session })
    }
    const separator = cmd ? ' && ' : '; '
    const { setup, command } = MOBILE_ACTIONS[action]
    const steps = ['npm install', ...(setup ? [setup] : []), command]
    terminal().write(session, `${steps.join(separator)}\r`)
  },
}))

let detectedFor: string | null = null
let timer: ReturnType<typeof setTimeout> | undefined

useWorkspaceStore.subscribe(() => {
  const id = liveId()
  if (id === detectedFor) return
  detectedFor = id
  useMobileStore.setState({ platforms: [] })
  void useMobileStore.getState().detect()
})

/** The server ends with its terminal: closed by hand, exited, or gone with its folder. */
useTerminalStore.subscribe(({ tabs }) => {
  const { serverSession } = useMobileStore.getState()
  if (serverSession === null) return
  if (tabs.some((tab) => tab.id === serverSession && tab.exitCode === null)) return
  useMobileStore.setState({ previewFor: null, serverSession: null })
})

/** The two files that decide may be created or edited while the folder is open. */
planeto.workspace.onChange((change) => {
  if (change.type === 'changed') {
    if (!change.paths.some((path) => path === 'package.json' || path === 'app.json')) return
  }
  clearTimeout(timer)
  timer = setTimeout(() => void useMobileStore.getState().detect(), 300)
})
