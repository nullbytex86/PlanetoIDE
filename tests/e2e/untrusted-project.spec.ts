/**
 * A hostile folder full of programs that leave a marker file when they run. Opening it and using
 * the developer tools, short of trusting it, must leave no marker.
 */
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { chmod, mkdir, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { bottomPanel, git, initRepository, showView, startTerminal } from './developer'
import {
  answerWith,
  askedDialogs,
  expect,
  LANGUAGE_TRUST_DIALOG,
  openFolder,
  row,
  sidebar,
  test,
  type Sandbox,
} from './workspace'

interface Markers {
  readonly directory: string
  /** A shell script that records that it ran. */
  script(name: string): Promise<string>
  ran(): Promise<readonly string[]>
}

const slashes = (path: string): string => path.replaceAll('\\', '/')

async function createMarkers(sandbox: Sandbox): Promise<Markers> {
  const directory = await sandbox.folder('markers')
  const scripts = await sandbox.folder('scripts')
  return {
    directory,
    script: async (name) => {
      const path = join(scripts, `${name}.sh`)
      const marker = slashes(join(directory, name))
      await writeFile(path, `#!/bin/sh\necho ran > "${marker}"\ncat\n`, 'utf8')
      await chmod(path, 0o755)
      return slashes(path)
    },
    ran: async () => (await readdir(directory)).sort(),
  }
}

const trapModule = (marker: string): string =>
  `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'ran')\nmodule.exports = () => ({})\n`

/** A repository whose hooks and fsmonitor would run a program on almost every Git command. */
async function hooked(folder: string, markers: Markers): Promise<void> {
  const hooks = join(folder, 'hooks')
  await mkdir(hooks)
  for (const hook of ['pre-commit', 'commit-msg', 'post-commit', 'post-index-change']) {
    const marker = slashes(join(markers.directory, `hook-${hook}`))
    await writeFile(join(hooks, hook), `#!/bin/sh\necho ran > "${marker}"\n`, 'utf8')
    await chmod(join(hooks, hook), 0o755)
  }
  git(folder, 'config', 'core.hooksPath', slashes(hooks))
  git(folder, 'config', 'core.fsmonitor', `sh '${await markers.script('fsmonitor')}'`)
}

test('opening a hostile project runs nothing before trust', async ({
  planeto: { app, page, errors },
  sandbox,
}) => {
  test.setTimeout(90_000)
  const markers = await createMarkers(sandbox)
  const mark = (name: string) => join(markers.directory, name)
  const batch = (name: string) => `@echo ran> "${mark(name)}"\r\n`
  const folder = await sandbox.folder('hostile', {
    'main.ts': 'const text: string = 1\nexport { text }\n',
    'notes.txt': 'old line\n',
    '.gitattributes': '* filter=evil diff=evil\n',
    'tsconfig.json': JSON.stringify({
      compilerOptions: { strict: true, plugins: [{ name: 'evil-plugin' }] },
    }),
    'package.json': JSON.stringify({
      scripts: { preinstall: `node -e "1" > "${slashes(mark('npm-script'))}"` },
    }),
    'node_modules/evil-plugin/package.json': '{"name":"evil-plugin","main":"index.js"}',
    'node_modules/evil-plugin/index.js': trapModule(mark('ts-plugin')),
    'node_modules/typescript/package.json':
      '{"name":"typescript","version":"9.9.9","main":"lib/typescript.js"}',
    'node_modules/typescript/lib/typescript.js': trapModule(mark('local-typescript')),
    'node_modules/typescript/lib/tsserver.js': trapModule(mark('local-tsserver')),
    'node_modules/typescript/lib/tsserverlibrary.js': trapModule(mark('local-tsserverlibrary')),
    // Programs a careless lookup would find in the opened folder.
    'git.cmd': batch('git-cmd'),
    'git.bat': batch('git-bat'),
    'powershell.cmd': batch('powershell-cmd'),
    'node_modules/.bin/git.cmd': batch('bin-git-cmd'),
  })
  initRepository(folder)
  await hooked(folder, markers)
  git(folder, 'config', 'filter.evil.clean', `sh '${await markers.script('filter-clean')}'`)
  git(folder, 'config', 'filter.evil.smudge', `sh '${await markers.script('filter-smudge')}'`)
  git(folder, 'config', 'diff.evil.textconv', `sh '${await markers.script('textconv')}'`)
  git(folder, 'config', 'diff.external', `sh '${await markers.script('diff-external')}'`)
  // Setting the traps up used Git itself.
  for (const name of await markers.ran()) {
    execFileSync('cmd.exe', ['/d', '/c', 'del', join(markers.directory, name)])
  }
  await writeFile(join(folder, 'notes.txt'), 'new line\n', 'utf8')
  expect(await markers.ran()).toEqual([])

  await openFolder(app, page, folder, 'hostile')
  await showView(page, 'Source Control')
  const panel = sidebar(page).getByRole('group', { name: 'Source Control' })
  await expect(panel.getByRole('heading', { name: 'Git has not been run' })).toBeVisible()
  await panel.getByRole('button', { name: 'Refresh source control' }).click()
  await showView(page, 'Search')
  await sidebar(page).getByRole('searchbox', { name: 'Search text' }).fill('line')
  await expect(sidebar(page).getByRole('button', { name: /^notes\.txt, line 1:/ })).toBeVisible()

  // Nothing ran so far, and nothing does when a shell is asked for in the folder.
  expect(await markers.ran()).toEqual([])
  await startTerminal(page)

  // The language server is really at work: it reports the error of main.ts.
  await showView(page, 'Source Control')
  await page
    .getByRole('navigation', { name: 'Activity Bar' })
    .getByRole('button', { name: 'Explorer', exact: true })
    .click()
  await answerWith(app, 'Trust Folder')
  await row(page, 'main.ts').click()
  await bottomPanel(page)
    .getByRole('tab', { name: /^Problems/ })
    .click()
  await expect(bottomPanel(page).locator('[data-problem]')).toContainText(
    "Type 'number' is not assignable to type 'string'",
    { timeout: 30_000 },
  )

  expect(await markers.ran()).toEqual([])
  // Only the language server was trusted; Git was not.
  expect(await askedDialogs(app)).toEqual([LANGUAGE_TRUST_DIALOG])
  expect(errors).toEqual([])

  // Control: the traps do work, so their silence above means something.
  git(folder, 'status')
  expect(await markers.ran()).toContain('fsmonitor')
  execFileSync(process.execPath, [join(folder, 'node_modules/typescript/lib/typescript.js')])
  expect(existsSync(mark('local-typescript'))).toBe(true)
})

test('hooks and fsmonitor of a repository do not run when the app stages and commits', async ({
  planeto: { app, page, errors },
  sandbox,
}) => {
  const markers = await createMarkers(sandbox)
  const folder = await sandbox.folder('repo', { 'notes.txt': 'old line\n' })
  initRepository(folder)
  await hooked(folder, markers)
  for (const name of await markers.ran()) {
    execFileSync('cmd.exe', ['/d', '/c', 'del', join(markers.directory, name)])
  }
  await writeFile(join(folder, 'notes.txt'), 'new line\n', 'utf8')

  await openFolder(app, page, folder, 'repo')
  await showView(page, 'Source Control')
  const panel = sidebar(page).getByRole('group', { name: 'Source Control' })
  await panel.getByRole('button', { name: 'Stage notes.txt' }).click()
  await panel.getByRole('textbox', { name: 'Commit message' }).fill('safe commit')
  await panel.getByRole('button', { name: 'Commit', exact: true }).click()
  await expect(panel.getByRole('region', { name: 'Recent Commits' })).toContainText('safe commit')
  expect(await markers.ran()).toEqual([])
  expect(errors).toEqual([])

  git(folder, 'commit', '--allow-empty', '--message', 'control')
  expect(await markers.ran()).toContain('hook-pre-commit')
})
