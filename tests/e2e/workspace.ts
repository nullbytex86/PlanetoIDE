/// <reference lib="dom" />
/**
 * Real folders for end-to-end tests: throwaway directories on disk, and replacements for the three
 * native calls of main (folder dialog, message box, Recycle Bin).
 */
import { realpathSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { ElectronApplication, Page } from '@playwright/test'
import { expect, removeProfile, test as base } from './app'

/** The label of the button to press; `null` presses whatever Escape would. */
export type Answer =
  | 'Save All'
  | "Don't Save"
  | 'Cancel'
  | 'Move to Recycle Bin'
  | 'Trust Repository'
  | 'Trust Folder'
  | 'Discard Changes'
  | 'Start preview'
  | null

export interface AskedDialog {
  readonly message: string
  readonly buttons: readonly string[]
}

/** Asked for the first TypeScript or JavaScript file of a folder; unanswered it means Cancel. */
export const LANGUAGE_TRUST_DIALOG: AskedDialog = {
  message: 'Trust this folder and start the language server?',
  buttons: ['Trust Folder', 'Cancel'],
}

interface NativeStubs {
  openPath: string | null
  savePath: string | null
  answer: string | null
  asked: { message: string; buttons: string[] }[]
  trashed: string[]
}

export interface Sandbox {
  readonly directory: string
  /** Creates a folder of the sandbox with the given files; returns its path. */
  folder(name: string, files?: Readonly<Record<string, string>>): Promise<string>
}

export async function createSandbox(): Promise<Sandbox> {
  const directory = realpathSync.native(await mkdtemp(join(tmpdir(), 'planeto-files-')))
  return {
    directory,
    folder: async (name, files = {}) => {
      const folder = join(directory, name)
      await mkdir(folder)
      for (const [path, content] of Object.entries(files)) {
        await mkdir(dirname(join(folder, path)), { recursive: true })
        await writeFile(join(folder, path), content, 'utf8')
      }
      return folder
    },
  }
}

/** Nothing outside `sandbox` can be deleted, and nothing reaches the real Recycle Bin. */
export async function stubNative(app: ElectronApplication, sandbox: string): Promise<void> {
  await app.evaluate(({ dialog, shell }, trashRoot) => {
    const stubs: NativeStubs = {
      openPath: null,
      savePath: null,
      answer: null,
      asked: [],
      trashed: [],
    }
    Object.assign(globalThis, { nativeStubs: stubs })
    dialog.showOpenDialog = () =>
      Promise.resolve(
        stubs.openPath === null
          ? { canceled: true, filePaths: [] }
          : { canceled: false, filePaths: [stubs.openPath] },
      )
    dialog.showSaveDialog = () =>
      Promise.resolve(
        stubs.savePath === null
          ? { canceled: true, filePath: '' }
          : { canceled: false, filePath: stubs.savePath },
      )
    dialog.showMessageBox = ((...args: unknown[]) => {
      const options = args.at(-1) as { message: string; buttons: string[]; cancelId: number }
      stubs.asked.push({ message: options.message, buttons: options.buttons })
      const index = stubs.answer === null ? -1 : options.buttons.indexOf(stubs.answer)
      return Promise.resolve({
        response: index < 0 ? options.cancelId : index,
        checkboxChecked: false,
      })
    }) as typeof dialog.showMessageBox
    shell.trashItem = async (path) => {
      const { relative, isAbsolute } = process.getBuiltinModule('node:path')
      const inside = relative(trashRoot, path)
      if (inside === '' || inside.startsWith('..') || isAbsolute(inside)) {
        throw new Error('Refusing to delete outside the test sandbox.')
      }
      await process.getBuiltinModule('node:fs/promises').rm(path, { recursive: true })
      stubs.trashed.push(inside.replaceAll('\\', '/'))
    }
  }, sandbox)
}

const stubsOf = (app: ElectronApplication): Promise<NativeStubs> =>
  app.evaluate(() => (globalThis as unknown as { nativeStubs: NativeStubs }).nativeStubs)

export const askedDialogs = async (app: ElectronApplication): Promise<readonly AskedDialog[]> =>
  (await stubsOf(app)).asked

/**
 * Every dialog but the language trust question, which a folder with TypeScript or JavaScript files
 * asks in passing and these scenarios leave unanswered. language.spec.ts is about that question.
 */
export const otherDialogs = async (app: ElectronApplication): Promise<readonly AskedDialog[]> =>
  (await askedDialogs(app)).filter((dialog) => dialog.message !== LANGUAGE_TRUST_DIALOG.message)

export const trashedPaths = async (app: ElectronApplication): Promise<readonly string[]> =>
  (await stubsOf(app)).trashed

export async function answerWith(app: ElectronApplication, answer: Answer): Promise<void> {
  await app.evaluate((_electron, value) => {
    ;(globalThis as unknown as { nativeStubs: NativeStubs }).nativeStubs.answer = value
  }, answer)
}

export async function chooseFolder(app: ElectronApplication, path: string | null): Promise<void> {
  await app.evaluate((_electron, value) => {
    ;(globalThis as unknown as { nativeStubs: NativeStubs }).nativeStubs.openPath = value
  }, path)
}

export async function chooseSavePath(app: ElectronApplication, path: string | null): Promise<void> {
  await app.evaluate((_electron, value) => {
    ;(globalThis as unknown as { nativeStubs: NativeStubs }).nativeStubs.savePath = value
  }, path)
}

/** Keeps the next folder dialog open until the returned function cancels it. */
export async function holdFolderDialog(app: ElectronApplication): Promise<() => Promise<void>> {
  await app.evaluate(({ dialog }) => {
    const previous = dialog.showOpenDialog
    dialog.showOpenDialog = () =>
      new Promise((resolve) => {
        Object.assign(globalThis, {
          cancelFolderDialog: () => {
            dialog.showOpenDialog = previous
            resolve({ canceled: true, filePaths: [] })
          },
        })
      })
  })
  return async () => {
    await expect.poll(() => app.evaluate(() => 'cancelFolderDialog' in globalThis)).toBe(true)
    await app.evaluate(() => {
      ;(globalThis as unknown as { cancelFolderDialog: () => void }).cancelFolderDialog()
    })
  }
}

/** Lets `app.close()` through even when a failed test left unsaved files behind. */
export const releaseApp = (app: ElectronApplication): Promise<void> =>
  answerWith(app, "Don't Save").catch(() => undefined)

// --- The workbench -----------------------------------------------------------

export const sidebar = (page: Page) => page.locator('#primary-sidebar')
export const row = (page: Page, path: string) =>
  sidebar(page).locator(`[role="treeitem"][data-path="${path}"]`)
export const tree = (page: Page, folderName: string) =>
  sidebar(page).getByRole('tree', { name: `${folderName} files` })
export const toolbar = (page: Page, name: string) =>
  sidebar(page).getByRole('button', { name, exact: true })
export const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true })
export const dirtyTab = (page: Page, name: string) => tab(page, `${name}, unsaved changes`)
export const editorText = (page: Page) => page.getByTestId('editor-ready').locator('.view-lines')
export const saved = (page: Page, name: string) =>
  page.getByRole('status').filter({ hasText: `Saved ${name}.` })

export async function showExplorer(page: Page): Promise<void> {
  const button = page
    .getByRole('navigation', { name: 'Activity Bar' })
    .getByRole('button', { name: 'Explorer', exact: true })
  // Clicking the active activity would hide the sidebar.
  if ((await button.getAttribute('aria-pressed')) !== 'true') await button.click()
  await expect(button).toHaveAttribute('aria-pressed', 'true')
}

export async function openFolder(
  app: ElectronApplication,
  page: Page,
  folder: string,
  name: string,
): Promise<void> {
  await showExplorer(page)
  await chooseFolder(app, folder)
  await page.keyboard.press('Control+o')
  await expect(tree(page, name)).toBeVisible()
}

export const editorInput = (page: Page) =>
  page.getByTestId('editor-ready').getByRole('textbox', { name: /^Code editor,/ })

/** Types a new first line into the document on screen, however far it is scrolled. */
export async function typeFirstLine(page: Page, text: string): Promise<void> {
  // Not a click: the first rendered line can be scrolled out of sight, behind the breadcrumbs.
  await editorInput(page).focus()
  await page.keyboard.press('Control+Home')
  await page.keyboard.type(text)
  await page.keyboard.press('Enter')
}

export const textOf = (path: string): Promise<string> => readFile(path, 'utf8')

export const test = base.extend<{ sandbox: Sandbox; native: undefined }>({
  sandbox: async ({ playwright }, use) => {
    // Playwright requires a destructured first argument; this fixture depends on nothing.
    void playwright
    const sandbox = await createSandbox()
    try {
      await use(sandbox)
    } finally {
      await removeProfile(sandbox.directory)
    }
  },
  native: [
    async ({ sandbox, planeto }, use) => {
      await stubNative(planeto.app, sandbox.directory)
      await use(undefined)
      await releaseApp(planeto.app)
    },
    { auto: true },
  ],
})

export { expect }
