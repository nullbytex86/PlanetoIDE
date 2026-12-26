/// <reference lib="dom" />
import { expect, test, version } from './app'

test('starts one frameless window with the workbench and no console errors', async ({
  planeto: { app, page, errors },
}) => {
  // Listeners are attached after the first load, so reload to observe a complete one.
  await page.reload()
  await expect(page.getByTestId('workbench-ready')).toBeVisible()
  await expect(page.getByRole('contentinfo', { name: 'Status Bar' })).toContainText(
    `Desktop · v${version}`,
  )
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1)
  expect(page.url()).toBe('app://renderer/index.html')
  // Live regions stay mounted so that new text is announced; none may say anything here.
  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(0)
  expect(errors).toEqual([])
})

test('loads images and bundled fonts under the production CSP', async ({ planeto: { page } }) => {
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  const broken = await page.evaluate(() =>
    Array.from(document.images)
      .filter((image) => !image.complete || image.naturalWidth === 0)
      .map((image) => image.src),
  )
  expect(broken).toEqual([])
  const failedFonts = await page.evaluate(() =>
    Array.from(document.fonts)
      .filter((font) => font.status === 'error')
      .map((font) => font.family),
  )
  expect(failedFonts).toEqual([])
})

test('gives the renderer no Node.js or Electron access', async ({ planeto: { app, page } }) => {
  const globals = await page.evaluate(() =>
    ['require', 'process', 'module', 'Buffer', 'global', 'ipcRenderer', 'electron'].filter(
      (name) => name in window,
    ),
  )
  expect(globals).toEqual([])

  const preferences = await app.evaluate(({ BrowserWindow }) => {
    // Not part of Electron's public typings.
    const contents = BrowserWindow.getAllWindows()[0]?.webContents as unknown as {
      getLastWebPreferences(): Record<string, unknown>
    }
    return contents.getLastWebPreferences()
  })
  expect(preferences).toMatchObject({
    contextIsolation: true,
    sandbox: true,
    webSecurity: true,
    nodeIntegration: false,
    nodeIntegrationInWorker: false,
    nodeIntegrationInSubFrames: false,
    webviewTag: false,
  })
})

test('exposes exactly the PlanetoApi shape on window.planeto', async ({ planeto: { page } }) => {
  const shape = await page.evaluate(() => {
    const api = window.planeto
    if (!api) return null
    return Object.fromEntries(
      Object.entries(api).map(([group, members]) => [
        group,
        Object.entries(members as object)
          .map(([name, value]) => `${name}:${typeof value}`)
          .sort(),
      ]),
    )
  })
  expect(shape).toEqual({
    window: [
      'close:function',
      'finishClose:function',
      'isMaximized:function',
      'minimize:function',
      'onMaximizedChange:function',
      'onSaveAllRequested:function',
      'runClipboardCommand:function',
      'setUnsavedCount:function',
      'toggleDevTools:function',
      'toggleMaximize:function',
      'zoom:function',
    ],
    workspace: [
      'closeFolder:function',
      'confirmUnsaved:function',
      'createDirectory:function',
      'createFile:function',
      'createProject:function',
      'getRecentFolders:function',
      'listDirectory:function',
      'onChange:function',
      'openFolder:function',
      'openRecent:function',
      'pickFile:function',
      'pickSavePath:function',
      'projectLocation:function',
      'readFile:function',
      'renameEntry:function',
      'restore:function',
      'saveSession:function',
      'trashEntry:function',
      'writeFile:function',
    ],
    preview: ['openExternal:function', 'start:function'],
    app: ['getInfo:function', 'setLanguage:function'],
    terminal: [
      'acknowledge:function',
      'close:function',
      'create:function',
      'listProfiles:function',
      'onData:function',
      'onExit:function',
      'resize:function',
      'write:function',
    ],
    search: [
      'cancel:function',
      'listFiles:function',
      'onDone:function',
      'onResults:function',
      'start:function',
    ],
    git: [
      'commit:function',
      'createBranch:function',
      'discard:function',
      'getDiff:function',
      'getLog:function',
      'getState:function',
      'listBranches:function',
      'onChanged:function',
      'stage:function',
      'switchBranch:function',
      'trust:function',
      'unstage:function',
    ],
    language: [
      'changeDocument:function',
      'closeDocument:function',
      'complete:function',
      'format:function',
      'getDefinition:function',
      'getState:function',
      'hover:function',
      'onDiagnostics:function',
      'onStateChange:function',
      'openDocument:function',
      'restart:function',
    ],
    map: ['scan:function'],
    ai: [
      'abort:function',
      'clearKey:function',
      'closeCli:function',
      'fetchModels:function',
      'listClis:function',
      'listProviders:function',
      'onChunk:function',
      'onCliData:function',
      'onCliExit:function',
      'onDone:function',
      'resizeCli:function',
      'saveCliImage:function',
      'saveProvider:function',
      'send:function',
      'startCli:function',
      'testConnection:function',
      'writeCli:function',
    ],
    tasks: [
      'load:function',
      'onAgentDone:function',
      'onAgentProgress:function',
      'runAgent:function',
      'runAgents:function',
      'save:function',
      'stopAgent:function',
    ],
    skills: [
      'agents:function',
      'browse:function',
      'copy:function',
      'deploy:function',
      'importFile:function',
      'installRemote:function',
      'list:function',
      'openUrl:function',
      'removeFromAgent:function',
      'saveAll:function',
      'search:function',
    ],
    music: [
      'getLyrics:function',
      'getNowPlaying:function',
      'mediaCommand:function',
      'openPlatform:function',
      'pickFiles:function',
      'seek:function',
      'setVolume:function',
    ],
    discord: ['getStatus:function', 'onStatusChanged:function', 'update:function'],
    system: [
      'getSystemInfo:function',
      'loadBackups:function',
      'onOpenRequest:function',
      'openLink:function',
      'openRequested:function',
      'saveBackups:function',
    ],
    account: [
      'cancelSignIn:function',
      'getState:function',
      'onStateChange:function',
      'openReleaseProgress:function',
      'publish:function',
      'rebuildAndUpdate:function',
      'signIn:function',
      'signOut:function',
    ],
    updates: [
      'check:function',
      'dismissWhatsNew:function',
      'download:function',
      'getReleaseHistory:function',
      'getState:function',
      'installNow:function',
      'installOnQuit:function',
      'onStateChange:function',
      'openLogs:function',
      'openReleasePage:function',
      'rebuildLocal:function',
      'relaunch:function',
      'remindLater:function',
      'setPreferences:function',
    ],
  })

  const info = await page.evaluate(() => window.planeto?.app.getInfo())
  expect(info).toMatchObject({ ok: true, value: { name: 'PlanetoIDE', version } })
})

// After a cancelled navigation Playwright's page object keeps "waiting for navigation to finish",
// so everything here is driven and observed from the main process.
test('blocks window.open and external navigation', async ({ planeto: { app } }) => {
  const run = <T>(script: string): Promise<T> =>
    app.evaluate(
      ({ BrowserWindow }, code) =>
        BrowserWindow.getAllWindows()[0]?.webContents.executeJavaScript(code, true),
      script,
    ) as Promise<T>

  await app.evaluate(({ BrowserWindow }) => {
    const seen: { url: string; blocked: boolean }[] = []
    Object.assign(globalThis, { seenNavigations: seen })
    // Registered after the application's own handler, so `defaultPrevented` is final.
    BrowserWindow.getAllWindows()[0]?.webContents.on('will-frame-navigate', (event) => {
      seen.push({ url: event.url, blocked: event.defaultPrevented })
    })
  })

  expect(
    await run<boolean>(`
      document.documentElement.dataset.marker = 'same-document'
      window.open('https://example.invalid/') === null
    `),
  ).toBe(true)
  await run(`window.location.assign('https://example.invalid/assign'); true`)
  await run(`
    const link = document.createElement('a')
    link.href = 'https://example.invalid/link'
    document.body.append(link)
    link.target = '_blank'
    link.click()
    link.target = '_self'
    link.click()
    link.remove()
    true
  `)

  const navigations = () =>
    app.evaluate(
      () =>
        (globalThis as unknown as { seenNavigations: { url: string; blocked: boolean }[] })
          .seenNavigations,
    )
  await expect.poll(async () => (await navigations()).length).toBeGreaterThanOrEqual(2)
  expect(await navigations()).toEqual(
    expect.arrayContaining([
      { url: 'https://example.invalid/assign', blocked: true },
      { url: 'https://example.invalid/link', blocked: true },
    ]),
  )
  expect((await navigations()).filter((entry) => !entry.blocked)).toEqual([])

  expect(
    await run<object>(`({
      url: location.href,
      marker: document.documentElement.dataset.marker,
      ready: document.querySelector('[data-testid="workbench-ready"]') !== null,
    })`),
  ).toEqual({ url: 'app://renderer/index.html', marker: 'same-document', ready: true })
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1)
})

test('enforces the CSP on inline scripts and network requests', async ({ planeto: { page } }) => {
  const result = await page.evaluate(async () => {
    const script = document.createElement('script')
    script.textContent = 'document.documentElement.dataset.injected = "true"'
    document.body.append(script)
    const fetched = await fetch('https://example.invalid/').then(
      () => true,
      () => false,
    )
    return { inlineRan: document.documentElement.dataset['injected'] === 'true', fetched }
  })
  expect(result).toEqual({ inlineRan: false, fetched: false })
})
