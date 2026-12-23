/// <reference lib="dom" />
import { bottomPanel, startTerminalButton, terminalInput } from './developer'
import { editorInput, expect, openFolder, row, test } from './workspace'

test('a shell that finishes starting does not take the focus from the editor', async ({
  planeto: { app, page },
  sandbox,
}) => {
  const folder = await sandbox.folder('alpha', { 'main.js': 'const a = 1\n' })
  // Holds back the answer of `terminal:create`, so that the user is certainly typing elsewhere
  // when the shell appears.
  await app.evaluate(({ ipcMain }) => {
    type Handler = (...args: unknown[]) => unknown
    const handlers = (ipcMain as unknown as { _invokeHandlers: Map<string, Handler> })
      ._invokeHandlers
    const create = handlers.get('terminal:create')
    if (!create) throw new Error('No handler for terminal:create.')
    const gate = new Promise<void>((resolve) => {
      Object.assign(globalThis, { releaseShell: resolve })
    })
    handlers.set('terminal:create', async (...args) => {
      await gate
      return create(...args)
    })
  })

  await openFolder(app, page, folder, 'alpha')
  await startTerminalButton(page).click()
  await expect(bottomPanel(page)).toContainText('Starting the shell')
  await row(page, 'main.js').click()
  await editorInput(page).focus()
  await expect(editorInput(page)).toBeFocused()

  await app.evaluate(() => {
    ;(globalThis as unknown as { releaseShell: () => void }).releaseShell()
  })
  await expect(terminalInput(page)).toBeAttached()
  // The emulator opens and focuses in one animation frame.
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  )
  await expect(editorInput(page)).toBeFocused({ timeout: 2_000 })
})
