import { describe, expect, it, vi } from 'vitest'
import {
  failure,
  guardedInvoke,
  isTrustedSender,
  success,
  type IpcHandlers,
} from '../../../src/main/core/ipc-guard'
import { IPC_INVOKE_ALLOWLIST, type IpcInvokeChannel } from '../../../src/shared/ipc-channels'
import { WORKSPACE_LIMITS } from '../../../src/shared/workspace-protocol'

const ORIGIN = 'app://renderer'
const trustedSender = { isOwnWindow: true, isMainFrame: true, url: `${ORIGIN}/index.html` }

function handlers(run: (...args: unknown[]) => void = () => undefined): IpcHandlers {
  const ok = (...args: unknown[]) => {
    run(...args)
    return success()
  }
  const none = (...args: unknown[]) => {
    run(...args)
    return failure('NOT_AVAILABLE', 'none')
  }
  return {
    'window:minimize': ok,
    'window:toggle-maximize': ok,
    'window:close': ok,
    'window:is-maximized': () => success(true),
    'window:set-unsaved-count': ok,
    'window:finish-close': ok,
    'window:run-clipboard-command': ok,
    'window:toggle-dev-tools': ok,
    'window:zoom': () => success(0.5),
    'workspace:open-folder': none,
    'workspace:project-location': none,
    'workspace:create-project': none,
    'workspace:pick-file': none,
    'workspace:pick-save-path': none,
    'workspace:open-recent': none,
    'workspace:restore': none,
    'workspace:close-folder': ok,
    'workspace:get-recent-folders': none,
    'workspace:save-session': ok,
    'workspace:confirm-unsaved': none,
    'workspace:list-directory': none,
    'workspace:read-file': none,
    'workspace:write-file': none,
    'workspace:create-file': ok,
    'workspace:create-directory': ok,
    'workspace:rename-entry': none,
    'workspace:trash-entry': ok,
    'preview:start': ok,
    'preview:open-external': ok,
    'app:get-info': none,
    'app:set-language': ok,
  }
}

const request = {
  path: 'src/a.ts',
  content: 'const a = 1\n',
  eol: 'lf',
  hasBom: false,
  expectedVersion: null,
}
const session = { expandedPaths: ['src'], openPaths: ['src/a.ts'], activePath: 'src/a.ts' }

/** One accepted argument tuple per channel. */
const VALID: Record<IpcInvokeChannel, readonly unknown[]> = {
  'window:minimize': [],
  'window:toggle-maximize': [],
  'window:close': [],
  'window:is-maximized': [],
  'window:set-unsaved-count': [0],
  'window:finish-close': [1, true],
  'window:run-clipboard-command': ['paste'],
  'window:toggle-dev-tools': [],
  'window:zoom': ['in'],
  'workspace:open-folder': [],
  'workspace:project-location': [false],
  'workspace:create-project': ['app', ['android', 'ios']],
  'workspace:pick-file': ['id'],
  'workspace:pick-save-path': ['id', 'src/a.ts'],
  'workspace:open-recent': ['id'],
  'workspace:restore': [],
  'workspace:close-folder': ['id'],
  'workspace:get-recent-folders': [],
  'workspace:save-session': ['id', session],
  'workspace:confirm-unsaved': [1],
  'workspace:list-directory': ['id', ''],
  'workspace:read-file': ['id', 'a.txt'],
  'workspace:write-file': ['id', request],
  'workspace:create-file': ['id', 'a.txt'],
  'workspace:create-directory': ['id', 'a'],
  'workspace:rename-entry': ['id', 'a.txt', 'b.txt'],
  'workspace:trash-entry': ['id', 'a.txt'],
  'preview:start': ['id', 'index.html'],
  'preview:open-external': ['id', 'index.html'],
  'app:get-info': [],
  'app:set-language': ['pl'],
}

describe('isTrustedSender', () => {
  it('accepts the main frame of our window on the renderer origin', () => {
    expect(isTrustedSender(trustedSender, ORIGIN)).toBe(true)
  })

  it.each([
    ['another window', { isOwnWindow: false }],
    ['a subframe', { isMainFrame: false }],
    ['another host', { url: 'app://evil/index.html' }],
    ['the preview origin', { url: 'planeto-preview://project/index.html' }],
    ['a web page', { url: 'https://renderer/index.html' }],
    ['a URL with credentials', { url: 'app://user:pw@renderer/index.html' }],
    ['a malformed URL', { url: 'not a url' }],
    ['an empty URL', { url: '' }],
  ])('rejects %s', (_name, override) => {
    expect(isTrustedSender({ ...trustedSender, ...override }, ORIGIN)).toBe(false)
  })
})

describe('guardedInvoke', () => {
  it('passes valid arguments of every allowlisted channel to its handler', async () => {
    for (const channel of IPC_INVOKE_ALLOWLIST) {
      const run = vi.fn()
      const result = await guardedInvoke(channel, true, VALID[channel], handlers(run))
      expect(result.ok || result.error.code === 'NOT_AVAILABLE', channel).toBe(true)
      if (run.mock.calls.length > 0) expect(run).toHaveBeenCalledWith(...VALID[channel])
    }
  })

  it('does not run the handler for an untrusted sender', async () => {
    const run = vi.fn()
    for (const channel of IPC_INVOKE_ALLOWLIST) {
      const result = await guardedInvoke(channel, false, VALID[channel], handlers(run))
      expect(result).toMatchObject({ ok: false, error: { code: 'UNAUTHORIZED_SENDER' } })
    }
    expect(run).not.toHaveBeenCalled()
  })

  it('rejects a wrong argument count on every channel', async () => {
    const run = vi.fn()
    for (const channel of IPC_INVOKE_ALLOWLIST) {
      const valid = VALID[channel]
      const wrong = [[...valid, undefined], ...(valid.length > 0 ? [valid.slice(0, -1)] : [])]
      for (const args of wrong) {
        const result = await guardedInvoke(channel, true, args, handlers(run))
        expect(result, channel).toMatchObject({ ok: false, error: { code: 'INVALID_ARGUMENT' } })
      }
    }
    expect(run).not.toHaveBeenCalled()
  })

  const longId = 'x'.repeat(65)
  const sparse = new Array<string>(2)

  it.each<[IpcInvokeChannel, string, unknown[]]>([
    ['window:set-unsaved-count', 'a negative count', [-1]],
    ['window:set-unsaved-count', 'a fraction', [1.5]],
    ['window:set-unsaved-count', 'NaN', [Number.NaN]],
    ['window:set-unsaved-count', 'a string', ['1']],
    ['window:set-unsaved-count', 'too many', [WORKSPACE_LIMITS.unsavedCount + 1]],
    ['window:finish-close', 'a string id', ['1', true]],
    ['window:finish-close', 'a truthy flag', [1, 1]],
    ['window:run-clipboard-command', 'another command', ['delete']],
    ['window:run-clipboard-command', 'a method name', ['toString']],
    ['window:run-clipboard-command', 'a list', [['paste']]],
    ['window:toggle-dev-tools', 'an argument', [true]],
    ['workspace:create-project', 'a path from the renderer', ['C:\\x', []]],
    ['workspace:create-project', 'traversal', ['..', []]],
    ['workspace:create-project', 'an unknown platform', ['app', ['web']]],
    ['workspace:project-location', 'a path from the renderer', ['C:\\x']],
    ['workspace:pick-file', 'a number', [1]],
    ['workspace:pick-save-path', 'the root', ['id', '']],
    ['workspace:pick-save-path', 'traversal', ['id', '../a.ts']],
    ['workspace:pick-save-path', 'an absolute path', ['id', 'C:/a.ts']],
    ['workspace:confirm-unsaved', 'zero files', [0]],
    ['workspace:open-recent', 'an empty id', ['']],
    ['workspace:open-recent', 'a long id', [longId]],
    ['workspace:close-folder', 'a number', [1]],
    ['workspace:list-directory', 'a parent path', ['id', '..']],
    ['workspace:read-file', 'the root', ['id', '']],
    ['workspace:read-file', 'traversal', ['id', 'a/../../b']],
    ['workspace:read-file', 'a drive', ['id', 'C:/Windows/win.ini']],
    ['workspace:read-file', 'a stream', ['id', 'a:b']],
    ['workspace:read-file', 'a backslash', ['id', 'a\\b']],
    ['workspace:read-file', 'a device', ['id', 'dir/CON']],
    ['workspace:read-file', 'the .git folder', ['id', '.GIT/config']],
    ['workspace:create-file', 'a hook', ['id', '.git/hooks/pre-commit']],
    ['workspace:trash-entry', 'a UNC path', ['id', '//server/share']],
    ['workspace:rename-entry', 'a nested name', ['id', 'a', 'b/c']],
    ['workspace:rename-entry', 'dot dot', ['id', 'a', '..']],
    ['workspace:rename-entry', '.git', ['id', 'a', '.git']],
    ['workspace:save-session', 'a missing field', ['id', { expandedPaths: [], openPaths: [] }]],
    ['workspace:save-session', 'an extra field', ['id', { ...session, extra: 1 }]],
    ['workspace:save-session', 'a bad path', ['id', { ...session, openPaths: ['../a'] }]],
    ['workspace:save-session', 'a sparse list', ['id', { ...session, openPaths: sparse }]],
    [
      'workspace:save-session',
      'too many tabs',
      ['id', { ...session, openPaths: new Array(WORKSPACE_LIMITS.sessionOpenPaths + 1).fill('a') }],
    ],
    ['workspace:write-file', 'null', ['id', null]],
    ['workspace:write-file', 'an extra field', ['id', { ...request, force: true }]],
    ['workspace:write-file', 'a missing field', ['id', { path: 'a', content: '' }]],
    ['workspace:write-file', 'a bad eol', ['id', { ...request, eol: 'cr' }]],
    ['workspace:write-file', 'a lone surrogate', ['id', { ...request, content: 'a\ud800b' }]],
    [
      'workspace:write-file',
      'oversized content',
      ['id', { ...request, content: 'a'.repeat(WORKSPACE_LIMITS.fileBytes + 1) }],
    ],
    ['workspace:write-file', 'a numeric version', ['id', { ...request, expectedVersion: 1 }]],
  ])('%s rejects %s', async (channel, _name, args) => {
    const run = vi.fn()
    const result = await guardedInvoke(channel, true, args, handlers(run))
    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_ARGUMENT' } })
    expect(run).not.toHaveBeenCalled()
  })

  it('accepts paired surrogates', async () => {
    const run = vi.fn()
    const content = { ...request, content: '\ud83d\ude00' }
    await guardedInvoke('workspace:write-file', true, ['id', content], handlers(run))
    expect(run).toHaveBeenCalled()
  })

  it('turns a thrown handler into INTERNAL without leaking the message', async () => {
    const error = new Error('secret C:\\path')
    const onError = vi.fn()
    const throwing = handlers(() => {
      throw error
    })
    const result = await guardedInvoke('window:minimize', true, [], throwing, onError)
    expect(result).toEqual({
      ok: false,
      error: { code: 'INTERNAL', message: 'The operation failed.' },
    })
    expect(onError).toHaveBeenCalledWith(error)
  })

  it('turns a rejected handler into INTERNAL', async () => {
    const rejecting: IpcHandlers = {
      ...handlers(),
      'app:get-info': () => Promise.reject(new Error('boom')),
    }
    const result = await guardedInvoke('app:get-info', true, [], rejecting)
    expect(result).toMatchObject({ ok: false, error: { code: 'INTERNAL' } })
  })
})
