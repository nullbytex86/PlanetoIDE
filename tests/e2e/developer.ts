/// <reference lib="dom" />
/** Helpers for the developer tools: terminal, activity views and throwaway Git repositories. */
import { execFileSync } from 'node:child_process'
import type { ElectronApplication, Page } from '@playwright/test'
import { expect } from './app'

export const bottomPanel = (page: Page) => page.locator('#bottom-panel')

export const terminalInput = (page: Page) =>
  page.getByRole('textbox', {
    name: 'Terminal input. Press Ctrl+Shift+M to leave the terminal.',
  })

export const terminalRows = (page: Page) => bottomPanel(page).locator('.xterm-rows')

export const startTerminalButton = (page: Page) =>
  bottomPanel(page).getByRole('button', { name: 'Start terminal', exact: true })

/** No shell starts by itself: asks for the first one and waits for its prompt. */
export async function startTerminal(page: Page): Promise<void> {
  await startTerminalButton(page).click()
  await terminalReady(page)
}

export async function terminalReady(page: Page): Promise<void> {
  await expect(terminalInput(page)).toBeAttached()
  await expect(terminalRows(page)).toContainText('PS ', { timeout: 30_000 })
}

/** Runs a line in the visible shell. */
export async function runInTerminal(page: Page, line: string): Promise<void> {
  await terminalInput(page).focus()
  await page.keyboard.type(line)
  await page.keyboard.press('Enter')
}

export async function showView(page: Page, name: 'Search' | 'Source Control'): Promise<void> {
  const button = page
    .getByRole('navigation', { name: 'Activity Bar' })
    .getByRole('button', { name: new RegExp(`^${name}`) })
  // Clicking the active activity would hide the sidebar.
  if ((await button.getAttribute('aria-pressed')) !== 'true') await button.click()
  await expect(button).toHaveAttribute('aria-pressed', 'true')
}

/** Runs the Git CLI on a fixture, without whatever the surrounding shell set for Git. */
export function git(folder: string, ...args: string[]): string {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith('GIT_')),
  )
  return execFileSync('git', args, { cwd: folder, env, encoding: 'utf8', windowsHide: true })
}

/** A repository with everything in the folder committed. Settings are local to the fixture. */
export function initRepository(folder: string): void {
  git(folder, 'init', '--quiet', '--initial-branch=main')
  git(folder, 'config', 'user.name', 'E2E Tester')
  git(folder, 'config', 'user.email', 'e2e@example.invalid')
  git(folder, 'config', 'core.autocrlf', 'false')
  git(folder, 'config', 'commit.gpgsign', 'false')
  git(folder, 'add', '--all')
  git(folder, 'commit', '--quiet', '--message', 'initial commit')
}

export interface Process {
  readonly ProcessId: number
  readonly ParentProcessId: number
  readonly Name: string
  readonly CommandLine: string | null
  readonly Created: string
}

export function processes(): Process[] {
  const script =
    'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine,' +
    "@{n='Created';e={[string]$_.CreationDate.Ticks}} | ConvertTo-Json -Compress"
  const output = execFileSync('powershell.exe', ['-NoProfile', '-Command', script], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    windowsHide: true,
  })
  return JSON.parse(output) as Process[]
}

/** The process `root` and all that descend from it. */
export function processTree(root: number): Process[] {
  const all = processes()
  const found = all.filter((entry) => entry.ProcessId === root)
  for (let index = 0; index < found.length; index += 1) {
    const parent = found[index] as Process
    found.push(
      ...all.filter(
        (entry) =>
          entry.ParentProcessId === parent.ProcessId &&
          // A reused parent id belongs to an older child.
          BigInt(entry.Created || '0') >= BigInt(parent.Created || '0') &&
          !found.some((known) => known.ProcessId === entry.ProcessId),
      ),
    )
  }
  return found
}

/** What the application has started: shells, and language servers. */
export async function appProcesses(
  app: ElectronApplication,
): Promise<{ readonly shells: string[]; readonly languageServers: number }> {
  const started = processTree(await app.evaluate(() => process.pid))
  return {
    shells: started
      // The app's own one-off PowerShell helpers (the Spotify query) are not terminal shells.
      .filter((entry) => !entry.CommandLine?.includes('-NonInteractive'))
      .map((entry) => entry.Name.toLowerCase())
      .filter((name) => ['powershell.exe', 'pwsh.exe', 'cmd.exe'].includes(name)),
    languageServers: started.filter((entry) =>
      entry.CommandLine?.includes('typescript-language-server'),
    ).length,
  }
}
