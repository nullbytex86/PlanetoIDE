import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TERMINAL_INVOKE, type TerminalInvokeMap } from '@shared/terminal'
import { createInputGate } from '../../../src/main/core/clipboard'
import { success } from '../../../src/main/core/ipc-guard'
import {
  createDomainHost,
  guardedToolInvoke,
  type ToolDomain,
  type ToolWorkspace,
} from '../../../src/main/core/tool-domain'
import { registerIpc, type IpcContext } from '../../../src/main/ipc'
import { createTerminalDomain } from '../../../src/main/terminal'
import { createMainWindow } from '../../../src/main/window'

const electron = vi.hoisted(() => ({
  handle: vi.fn(),
  webContentsOn: vi.fn(),
}))

vi.mock('electron', () => ({
  app: { isPackaged: true, getAppPath: () => '.' },
  ipcMain: { handle: electron.handle },
  screen: { getPrimaryDisplay: () => ({ workAreaSize: { width: 1920, height: 1080 } }) },
  BrowserWindow: class {
    webContents = { on: electron.webContentsOn }
    once = vi.fn()
    on = vi.fn()
    loadURL = () => Promise.resolve()
  },
}))

beforeEach(() => vi.resetAllMocks())

const close = vi.fn(() => success())

function domain(): ToolDomain<TerminalInvokeMap> {
  const stub = createTerminalDomain({
    getWorkspace: () => null,
    emit: () => undefined,
    confirm: () => Promise.resolve(null),
    trash: () => Promise.resolve(success()),
  })
  return {
    ...stub,
    validators: {
      ...stub.validators,
      [TERMINAL_INVOKE.close]: (args): args is [string, string] =>
        args.length === 2 && args.every((arg) => typeof arg === 'string'),
    },
    handlers: { ...stub.handlers, [TERMINAL_INVOKE.close]: close },
  }
}

const code = (errorCode: string) => ({ ok: false, error: { code: errorCode } })

describe('guarded tool requests', () => {
  const run = (trusted: boolean, args: unknown[]) =>
    guardedToolInvoke(domain(), TERMINAL_INVOKE.close, trusted, args)

  it('never lets an unknown sender or bad arguments reach the handler', async () => {
    expect(await run(false, ['w', 's'])).toMatchObject(code('UNAUTHORIZED_SENDER'))
    for (const args of [[], ['w'], ['w', 1], ['w', 's', 's']]) {
      expect(await run(true, args)).toMatchObject(code('INVALID_ARGUMENT'))
    }
    expect(close).not.toHaveBeenCalled()
    expect(await run(true, ['w', 's'])).toEqual({ ok: true })
    expect(close).toHaveBeenCalledWith('w', 's')
  })

  it('turns a thrown handler into INTERNAL without its message', async () => {
    close.mockImplementationOnce(() => {
      throw new Error('C:\\secret')
    })
    const result = await run(true, ['w', 's'])
    expect(result).toMatchObject(code('INTERNAL'))
    expect(JSON.stringify(result)).not.toContain('secret')
  })

  it('registers the allowlist behind the sender check of the core channels', async () => {
    const mainFrame = { url: 'app://renderer/index.html' }
    const webContents = { mainFrame }
    const register = registerIpc({
      getWindow: () => ({ webContents }),
      rendererOrigin: 'app://renderer',
    } as unknown as IpcContext)
    electron.handle.mockClear()
    register(domain())
    expect(electron.handle.mock.calls.map(([channel]) => channel)).toEqual(
      Object.values(TERMINAL_INVOKE),
    )

    const handler = electron.handle.mock.calls.find(
      ([channel]) => channel === TERMINAL_INVOKE.close,
    )?.[1] as (...args: unknown[]) => Promise<unknown>
    const foreign = { sender: {}, senderFrame: mainFrame }
    expect(await handler(foreign, 'w', 's')).toMatchObject(code('UNAUTHORIZED_SENDER'))
    const subframe = { sender: webContents, senderFrame: { url: mainFrame.url } }
    expect(await handler(subframe, 'w', 's')).toMatchObject(code('UNAUTHORIZED_SENDER'))
    expect(close).not.toHaveBeenCalled()
    expect(await handler({ sender: webContents, senderFrame: mainFrame }, 'w', 's')).toEqual({
      ok: true,
    })
  })
})

describe('domain host', () => {
  const workspace = { id: 'one' } as ToolWorkspace
  const change = (workspaceId: string) => ({ type: 'overflow', workspaceId }) as const

  it('keeps going when one domain fails, and forwards changes of the open folder only', () => {
    const onError = vi.fn()
    const host = createDomainHost(onError)
    const fail = () => {
      throw new Error('broken')
    }
    const register = vi.fn()
    const healthy = {
      ...domain(),
      onWorkspaceOpened: vi.fn(),
      onWorkspaceClosed: vi.fn(),
      onFilesChanged: vi.fn(),
    }
    host.install<TerminalInvokeMap>(fail, register)
    host.install(
      () => ({ ...domain(), onWorkspaceOpened: fail, onWorkspaceClosed: fail }),
      register,
    )
    host.install(() => healthy, register)
    expect(register).toHaveBeenCalledTimes(2)

    host.filesChanged(change('one'))
    host.opened(workspace)
    host.filesChanged(change('one'))
    host.filesChanged(change('other'))
    host.closed('one')
    host.filesChanged(change('one'))

    expect(healthy.onWorkspaceOpened).toHaveBeenCalledWith(workspace)
    expect(healthy.onWorkspaceClosed).toHaveBeenCalledWith('one')
    expect(healthy.onFilesChanged).toHaveBeenCalledTimes(1)
    expect(onError).toHaveBeenCalledTimes(3)
  })
})

describe('window', () => {
  it('reports a new document and a dead renderer', () => {
    const gone = vi.fn()
    const closeGuard = { reset: vi.fn() } as unknown as Parameters<typeof createMainWindow>[1]
    createMainWindow('app://renderer/index.html', closeGuard, gone, createInputGate())
    const listener = (name: string) =>
      electron.webContentsOn.mock.calls.find(([event]) => event === name)?.[1] as (
        ...args: unknown[]
      ) => void

    listener('did-navigate')()
    expect(gone).toHaveBeenCalledTimes(1)
    vi.spyOn(console, 'error').mockImplementationOnce(() => undefined)
    listener('render-process-gone')({}, { reason: 'crashed' })
    expect(gone).toHaveBeenCalledTimes(2)
  })
})
