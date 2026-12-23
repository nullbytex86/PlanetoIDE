/// <reference lib="dom" />
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createProfile, launch, removeProfile, type RunningApp } from './app'
import {
  answerWith,
  askedDialogs,
  otherDialogs,
  chooseFolder,
  createSandbox,
  dirtyTab,
  editorText,
  expect,
  openFolder,
  releaseApp,
  row,
  showExplorer,
  stubNative,
  tab,
  test,
  textOf,
  toolbar,
  tree,
  typeFirstLine,
  type Sandbox,
} from './workspace'

const ORIGINAL = 'const DISK_MARKER = 1\n'
const MINE = `// MINE\n${ORIGINAL}`
const UNSAVED_DIALOG = {
  message: 'You have unsaved changes in 1 file.',
  buttons: ['Save All', "Don't Save", 'Cancel'],
}

/** A folder whose `main.js` is open with one unsaved line. */
async function makeDirty({ app, page }: RunningApp, sandbox: Sandbox): Promise<string> {
  const folder = await sandbox.folder('alpha', { 'main.js': ORIGINAL })
  await openFolder(app, page, folder, 'alpha')
  await row(page, 'main.js').click()
  await expect(editorText(page)).toContainText('DISK_MARKER')
  await typeFirstLine(page, '// MINE')
  await expect(dirtyTab(page, 'main.js')).toBeVisible()
  return join(folder, 'main.js')
}

const closeButton = ({ page }: RunningApp) => page.getByRole('button', { name: 'Close window' })

test('keeps the window open when closing with unsaved files is cancelled', async ({
  planeto,
  sandbox,
}) => {
  const { app, page } = planeto
  const file = await makeDirty(planeto, sandbox)
  await answerWith(app, 'Cancel')
  await closeButton(planeto).click()
  await expect.poll(() => otherDialogs(app)).toEqual([UNSAVED_DIALOG])
  await expect(dirtyTab(page, 'main.js')).toBeVisible()
  expect(await textOf(file)).toBe(ORIGINAL)

  // The next attempt asks again.
  await closeButton(planeto).click()
  await expect.poll(() => otherDialogs(app)).toEqual([UNSAVED_DIALOG, UNSAVED_DIALOG])
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1)
})

test("closes without writing on Don't Save", async ({ planeto, sandbox }) => {
  const file = await makeDirty(planeto, sandbox)
  await answerWith(planeto.app, "Don't Save")
  const closed = planeto.app.waitForEvent('close')
  // The window can be gone before the click reports back, which Playwright treats as an error.
  const click = closeButton(planeto).click()
  await Promise.all([closed, click.catch(() => undefined)])
  expect(await textOf(file)).toBe(ORIGINAL)
})

test('writes every file before closing on Save All', async ({ planeto, sandbox }) => {
  const file = await makeDirty(planeto, sandbox)
  await answerWith(planeto.app, 'Save All')
  const closed = planeto.app.waitForEvent('close')
  // The window can be gone before the click reports back, which Playwright treats as an error.
  const click = closeButton(planeto).click()
  await Promise.all([closed, click.catch(() => undefined)])
  expect(await textOf(file)).toBe(MINE)
})

test('stays open when Save All runs into an outside change', async ({ planeto, sandbox }) => {
  const { app, page } = planeto
  const file = await makeDirty(planeto, sandbox)
  await writeFile(file, 'outside\n')
  await expect(page.getByRole('region', { name: 'File conflict' })).toBeVisible()
  await answerWith(app, 'Save All')
  await closeButton(planeto).click()
  await showExplorer(page)
  await expect(page.locator('#primary-sidebar').getByRole('status')).toHaveText(
    '1 file was not saved.',
  )
  await expect(dirtyTab(page, 'main.js')).toBeVisible()
  expect(await textOf(file)).toBe('outside\n')
})

test('switching folders shows the right main.js, also from Recent Folders', async ({
  planeto: { app, page, errors },
  sandbox,
}) => {
  const alpha = await sandbox.folder('alpha', { 'main.js': 'const ALPHA_MARKER = 1\n' })
  const beta = await sandbox.folder('beta', { 'main.js': 'const BETA_MARKER = 2\n' })
  const show = async (marker: string) => {
    await row(page, 'main.js').click()
    await expect(editorText(page)).toContainText(marker)
  }
  const recent = async (name: string) => {
    await toolbar(page, 'File actions').click()
    await page
      .getByRole('menu', { name: 'File actions' })
      .getByRole('menuitem', { name: new RegExp(`^${name}`) })
      .click()
    await expect(tree(page, name)).toBeVisible()
  }

  await openFolder(app, page, alpha, 'alpha')
  await show('ALPHA_MARKER')
  await openFolder(app, page, beta, 'beta')
  await expect(tab(page, 'main.js')).toHaveCount(0)
  await show('BETA_MARKER')
  await expect(editorText(page)).not.toContainText('ALPHA_MARKER')

  // Each folder comes back with its own session.
  await recent('alpha')
  await expect(editorText(page)).toContainText('ALPHA_MARKER')
  await expect(editorText(page)).not.toContainText('BETA_MARKER')
  await recent('beta')
  await expect(editorText(page)).toContainText('BETA_MARKER')

  await toolbar(page, 'File actions').click()
  await page.getByRole('menuitem', { name: 'Close Folder' }).click()
  await expect(tree(page, 'Workspace')).toBeVisible()
  // The demo's own main document is back.
  await expect(tab(page, 'app.ts')).toBeVisible()
  await expect(editorText(page)).toContainText('startApp')
  await expect(editorText(page)).not.toContainText('BETA_MARKER')
  expect(await otherDialogs(app)).toEqual([])
  expect(errors).toEqual([])
})

test('asks about unsaved files before another folder replaces them', async ({
  planeto,
  sandbox,
}) => {
  const { app, page } = planeto
  const file = await makeDirty(planeto, sandbox)
  const beta = await sandbox.folder('beta', { 'main.js': 'const BETA_MARKER = 2\n' })
  await chooseFolder(app, beta)

  await answerWith(app, 'Cancel')
  await page.keyboard.press('Control+o')
  await expect.poll(() => otherDialogs(app)).toEqual([UNSAVED_DIALOG])
  await expect(tree(page, 'alpha')).toBeVisible()
  await expect(dirtyTab(page, 'main.js')).toBeVisible()

  await answerWith(app, 'Save All')
  await page.keyboard.press('Control+o')
  await expect(tree(page, 'beta')).toBeVisible()
  expect(await textOf(file)).toBe(MINE)
})

test('offers no Save for unsaved demo edits when a folder is opened', async ({
  planeto: { app, page },
  sandbox,
}) => {
  const folder = await sandbox.folder('alpha', { 'a.txt': 'a' })
  await expect(editorText(page)).toContainText('startApp')
  await typeFirstLine(page, '// demo edit')
  await expect(dirtyTab(page, 'app.ts')).toBeVisible()
  await answerWith(app, "Don't Save")
  await openFolder(app, page, folder, 'alpha')
  expect(await askedDialogs(app)).toEqual([
    { message: 'You have unsaved changes in 1 file.', buttons: ["Don't Save", 'Cancel'] },
  ])
})

test('restores the folder, tabs and active file after a restart', async ({
  playwright: { _electron },
}) => {
  const profile = await createProfile()
  const sandbox = await createSandbox()
  let running: RunningApp | undefined
  const start = async () => {
    running = await launch(profile, _electron)
    await stubNative(running.app, sandbox.directory)
    return running
  }
  const quit = async () => {
    await running?.app.close()
    running = undefined
  }
  // The session is written with a delay; quitting earlier would lose it by design.
  const storedSession = async () => {
    const text = await textOf(join(profile, 'workspace-state.json')).catch(() => '{}')
    const stored = JSON.parse(text) as { folders?: { session: object }[] }
    return stored.folders?.[0]?.session
  }
  try {
    const folder = await sandbox.folder('alpha', {
      'main.js': 'const MAIN_MARKER = 1\n',
      'src/app.ts': 'export const APP_MARKER = 2\n',
    })
    const first = await start()
    await openFolder(first.app, first.page, folder, 'alpha')
    await row(first.page, 'main.js').click()
    await row(first.page, 'src').click()
    await row(first.page, 'src/app.ts').click()
    await expect(editorText(first.page)).toContainText('APP_MARKER')
    await expect.poll(storedSession).toEqual({
      expandedPaths: ['src'],
      openPaths: ['main.js', 'src/app.ts'],
      activePath: 'src/app.ts',
    })
    await quit()

    const second = await start()
    await showExplorer(second.page)
    await expect(tree(second.page, 'alpha')).toBeVisible()
    await expect(second.page.getByRole('contentinfo', { name: 'Status Bar' })).toContainText(
      'alpha',
    )
    await expect(tab(second.page, 'main.js')).toBeVisible()
    await expect(tab(second.page, 'app.ts')).toHaveAttribute('aria-selected', 'true')
    await expect(row(second.page, 'src')).toHaveAttribute('aria-expanded', 'true')
    await expect(row(second.page, 'src/app.ts')).toBeVisible()
    await expect(editorText(second.page)).toContainText('APP_MARKER')
    expect(second.errors).toEqual([])

    // A closed folder is not reopened.
    await toolbar(second.page, 'File actions').click()
    await second.page.getByRole('menuitem', { name: 'Close Folder' }).click()
    await expect(tree(second.page, 'Workspace')).toBeVisible()
    await quit()

    const third = await start()
    await showExplorer(third.page)
    await expect(tree(third.page, 'Workspace')).toBeVisible()
    await toolbar(third.page, 'File actions').click()
    await expect(third.page.getByRole('menuitem', { name: /^alpha/ })).toBeVisible()
  } finally {
    if (running) await releaseApp(running.app)
    await running?.app.close().catch(() => undefined)
    await removeProfile(profile)
    await removeProfile(sandbox.directory)
  }
})
