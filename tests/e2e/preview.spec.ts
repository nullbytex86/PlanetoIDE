/// <reference lib="dom" />
/**
 * The Live Preview: a page of the open folder beside the editor, in a frame that has no access to
 * the application and only reads the visible files of that folder.
 */
import type { ElectronApplication, Page } from '@playwright/test'
import {
  answerWith,
  askedDialogs,
  expect,
  openFolder,
  row,
  saved,
  test,
  typeFirstLine,
} from './workspace'

const QUESTION = 'Start a preview of the files in this folder?'

const PAGE = `<!doctype html>
<html>
  <body>
    <h1 id="title">First version</h1>
    <p id="script">script did not run</p>
    <script>document.getElementById('script').textContent = 'script ran'</script>
  </body>
</html>
`

const panel = (page: Page) => page.locator('[data-region="preview"]')
const frameOf = (page: Page) => page.frameLocator('iframe[title="Preview of index.html"]')
const toggle = (page: Page) =>
  page.getByRole('group', { name: 'Layout' }).getByRole('button', { name: 'Live Preview' })

async function openPanel(page: Page): Promise<void> {
  await toggle(page).click()
  await expect(panel(page)).toBeVisible()
}

async function startPreview(app: ElectronApplication, page: Page): Promise<void> {
  await openPanel(page)
  await answerWith(app, 'Start preview')
  await panel(page).getByRole('button', { name: 'Start Preview' }).click()
  await expect(frameOf(page).locator('#script')).toHaveText('script ran')
}

test('shows the page beside the editor and reloads it after a save', async ({
  planeto: { app, page, errors },
  sandbox,
}) => {
  const folder = await sandbox.folder('site', { 'index.html': PAGE })
  await openFolder(app, page, folder, 'site')
  await row(page, 'index.html').click()
  await expect(page.getByTestId('editor-ready')).toBeVisible()
  await startPreview(app, page)

  const editorBox = await page.getByTestId('editor-ready').boundingBox()
  const previewBox = await panel(page).boundingBox()
  expect(editorBox).not.toBeNull()
  expect(previewBox).not.toBeNull()
  const editorRight = (editorBox?.x ?? Infinity) + (editorBox?.width ?? 0)
  expect(previewBox?.x).toBeGreaterThanOrEqual(editorRight)

  await typeFirstLine(page, '<h2 id="added">Saved change</h2>')
  await page.keyboard.press('Control+s')
  await expect(saved(page, 'index.html')).toBeVisible()
  await expect(frameOf(page).locator('#added')).toHaveText('Saved change')

  await panel(page).getByRole('button', { name: 'Maximize Preview' }).click()
  await expect(page.getByTestId('editor-ready')).toBeHidden()
  await panel(page).getByRole('button', { name: 'Close Preview' }).click()
  await expect(panel(page)).toBeHidden()
  await expect(page.getByTestId('editor-ready')).toBeVisible()
  expect(errors).toEqual([])
})

test('runs nothing until the user agrees, and asks once per folder', async ({
  planeto: { app, page },
  sandbox,
}) => {
  const folder = await sandbox.folder('site', { 'index.html': PAGE })
  await openFolder(app, page, folder, 'site')
  await openPanel(page)

  await answerWith(app, 'Cancel')
  await panel(page).getByRole('button', { name: 'Start Preview' }).click()
  await expect
    .poll(async () => (await askedDialogs(app)).filter((d) => d.message === QUESTION).length)
    .toBe(1)
  await expect(panel(page).locator('iframe')).toHaveCount(0)

  await answerWith(app, 'Start preview')
  await panel(page).getByRole('button', { name: 'Start Preview' }).click()
  await expect(frameOf(page).locator('#script')).toHaveText('script ran')
  await panel(page).getByRole('button', { name: 'Reload Preview' }).click()
  await expect(frameOf(page).locator('#script')).toHaveText('script ran')
  expect((await askedDialogs(app)).filter((d) => d.message === QUESTION)).toHaveLength(2)
})

test('isolates the page from the application and hides hidden files', async ({
  planeto: { app, page },
  sandbox,
}) => {
  const folder = await sandbox.folder('site', {
    'index.html': PAGE,
    'data.json': '{"ok":true}',
    '.env': 'SECRET=1',
  })
  await openFolder(app, page, folder, 'site')
  await startPreview(app, page)
  await expect(panel(page).locator('iframe')).toHaveAttribute('sandbox', 'allow-scripts')

  const inside = await frameOf(page)
    .locator('body')
    .evaluate(async () => {
      let parentReached = true
      try {
        void window.parent.document.title
      } catch {
        parentReached = false
      }
      const status = (path: string) =>
        fetch(path).then(
          (response) => response.status,
          () => 'blocked',
        )
      return {
        origin: window.origin,
        globals: ['planeto', 'require', 'process'].filter((name) => name in window),
        parentReached,
        visible: await status('data.json'),
        hidden: await status('.env'),
        outside: await status('..%2F..%2Fsecret.txt'),
      }
    })
  expect(inside).toEqual({
    origin: 'null',
    globals: [],
    parentReached: false,
    visible: 200,
    hidden: 404,
    outside: 404,
  })
})

test('opens the page in the external browser', async ({ planeto: { app, page }, sandbox }) => {
  const folder = await sandbox.folder('site', { 'index.html': PAGE })
  await openFolder(app, page, folder, 'site')
  await app.evaluate(({ shell }) => {
    const opened: string[] = []
    Object.assign(globalThis, { openedPaths: opened })
    shell.openPath = (path) => {
      opened.push(path.replaceAll('\\', '/'))
      return Promise.resolve('')
    }
  })
  await startPreview(app, page)

  await panel(page).getByRole('button', { name: 'Open Page in Browser' }).click()

  await expect
    .poll(() =>
      app.evaluate(() => (globalThis as unknown as { openedPaths: string[] }).openedPaths),
    )
    .toEqual([`${folder.replaceAll('\\', '/')}/index.html`])
})
