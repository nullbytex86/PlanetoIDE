/** The window wiring of UPDATE 1: the two new window channels and the input they depend on. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { IPC_INVOKE } from '@shared/ipc-channels'
import { createInputGate } from '../../../src/main/core/clipboard'
import { registerIpc, type IpcContext } from '../../../src/main/ipc'
import { createMainWindow } from '../../../src/main/window'

const electron = vi.hoisted(() => ({
  app: { isPackaged: false, getAppPath: () => '.' },
  handle: vi.fn(),
  webContentsOn: vi.fn(),
  windowOptions: vi.fn(),
  toggleDevTools: vi.fn(),
}))

vi.mock('electron', () => ({
  app: electron.app,
  ipcMain: { handle: electron.handle },
  screen: { getPrimaryDisplay: () => ({ workAreaSize: { width: 1920, height: 1080 } }) },
  BrowserWindow: class {
    constructor(options: unknown) {
      electron.windowOptions(options)
    }
    webContents = { on: electron.webContentsOn, toggleDevTools: electron.toggleDevTools }
    once = vi.fn()
    on = vi.fn()
    loadURL = () => Promise.resolve()
  },
}))

beforeEach(() => {
  vi.resetAllMocks()
  electron.app.isPackaged = false
})

const closeGuard = { reset: vi.fn() } as unknown as Parameters<typeof createMainWindow>[1]

function createWindow(userInput = createInputGate()) {
  createMainWindow('app://renderer/index.html', closeGuard, () => undefined, userInput)
  const listener = (name: string) => {
    const found = electron.webContentsOn.mock.calls.filter(([event]) => event === name)
    return (input: object) => {
      const event = { preventDefault: vi.fn() }
      for (const [, listen] of found) (listen as (...args: unknown[]) => void)(event, input)
    }
  }
  return { userInput, listener }
}

const keyDown = (key: string, modifiers: object = {}) => ({
  type: 'keyDown',
  key,
  control: false,
  shift: false,
  isAutoRepeat: false,
  ...modifiers,
})

describe('main window', () => {
  it('keeps the hardening and paints the new background', () => {
    createWindow()
    expect(electron.windowOptions).toHaveBeenCalledWith(
      expect.objectContaining({
        backgroundColor: '#121316',
        webPreferences: expect.objectContaining({
          contextIsolation: true,
          sandbox: true,
          webSecurity: true,
          nodeIntegration: false,
          webviewTag: false,
        }),
      }),
    )
  })

  it('leaves F12 to the editor and keeps Ctrl+Shift+I', () => {
    const { listener } = createWindow()
    listener('before-input-event')(keyDown('F12'))
    expect(electron.toggleDevTools).not.toHaveBeenCalled()
    listener('before-input-event')(keyDown('I', { control: true, shift: true }))
    expect(electron.toggleDevTools).toHaveBeenCalledOnce()
  })

  it('records clicks and activation keys as user input', () => {
    const { userInput, listener } = createWindow()
    listener('input-event')({ type: 'mouseMove' })
    listener('before-input-event')(keyDown('a'))
    expect(userInput.consume()).toBe(false)
    listener('input-event')({ type: 'mouseDown' })
    expect(userInput.consume()).toBe(true)
    listener('before-input-event')(keyDown('Enter'))
    expect(userInput.consume()).toBe(true)
  })

  it('forgets the input when the document changes', () => {
    const { userInput, listener } = createWindow()
    listener('input-event')({ type: 'mouseDown' })
    listener('did-navigate')({})
    expect(userInput.consume()).toBe(false)
  })
})

describe('window channels', () => {
  function register() {
    const mainFrame = { url: 'app://renderer/index.html', osProcessId: 1, frames: [] }
    const webContents = {
      mainFrame,
      focusedFrame: mainFrame,
      isFocused: () => true,
      paste: vi.fn(),
      toggleDevTools: electron.toggleDevTools,
    }
    const userInput = createInputGate()
    registerIpc({
      getWindow: () => ({ isFocused: () => true, webContents }),
      rendererOrigin: 'app://renderer',
      userInput,
    } as unknown as IpcContext)
    const invoke = (channel: string, args: unknown[] = [], sender: unknown = webContents) => {
      const handler = electron.handle.mock.calls.find(([name]) => name === channel)?.[1] as (
        ...all: unknown[]
      ) => Promise<unknown>
      return handler({ sender, senderFrame: mainFrame }, ...args)
    }
    return { webContents, userInput, invoke }
  }

  const code = (errorCode: string) => ({ ok: false, error: { code: errorCode } })
  const paste = IPC_INVOKE.windowRunClipboardCommand

  it('pastes only for our window and after user input', async () => {
    const { webContents, userInput, invoke } = register()
    expect(await invoke(paste, ['paste'])).toMatchObject(code('NOT_AVAILABLE'))
    userInput.note()
    expect(await invoke(paste, ['paste'], {})).toMatchObject(code('UNAUTHORIZED_SENDER'))
    expect(await invoke(paste, ['paste', 'x'])).toMatchObject(code('INVALID_ARGUMENT'))
    expect(webContents.paste).not.toHaveBeenCalled()
    expect(await invoke(paste, ['paste'])).toMatchObject({ ok: true })
    expect(webContents.paste).toHaveBeenCalledOnce()
  })

  it('toggles the developer tools only in an unpackaged app', async () => {
    const { invoke } = register()
    expect(await invoke(IPC_INVOKE.windowToggleDevTools)).toMatchObject({ ok: true })
    electron.app.isPackaged = true
    expect(await invoke(IPC_INVOKE.windowToggleDevTools)).toMatchObject(code('NOT_AVAILABLE'))
    expect(electron.toggleDevTools).toHaveBeenCalledOnce()
  })
})
