import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { git, initRepository, showView } from './developer'
import { answerWith, askedDialogs, expect, openFolder, sidebar, test, textOf } from './workspace'

test('shows the status, the diff, stages, commits and discards in a real repository', async ({
  planeto: { app, page, errors },
  sandbox,
}) => {
  const folder = await sandbox.folder('repo', { 'notes.txt': 'old line\n' })
  initRepository(folder)
  await writeFile(join(folder, 'notes.txt'), 'new line\n', 'utf8')
  await writeFile(join(folder, 'added.txt'), 'brand new\n', 'utf8')

  await openFolder(app, page, folder, 'repo')
  await showView(page, 'Source Control')
  const panel = sidebar(page).getByRole('group', { name: 'Source Control' })
  const statusBar = page.getByRole('contentinfo', { name: 'Status Bar' })
  await expect(statusBar).toContainText('main')
  await expect(statusBar).toContainText('2 change')

  await panel.getByRole('button', { name: 'notes.txt, Modified, not staged. Show changes' }).click()
  const diff = page.getByTestId('diff-view')
  await expect(diff.getByRole('heading', { name: 'notes.txt' })).toBeVisible()
  await expect(diff).toContainText('old line')
  await expect(diff).toContainText('new line')
  await diff.getByRole('button', { name: 'Close diff' }).click()
  await expect(diff).toHaveCount(0)

  const commit = panel.getByRole('button', { name: 'Commit', exact: true })
  await expect(commit).toBeDisabled()
  await panel.getByRole('button', { name: 'Stage notes.txt' }).click()
  await expect(panel.getByRole('button', { name: 'Unstage notes.txt' })).toBeVisible()
  expect(git(folder, 'diff', '--cached', '--name-only').trim()).toBe('notes.txt')

  await panel.getByRole('textbox', { name: 'Commit message' }).fill('change the notes')
  await commit.click()
  await expect(panel.getByRole('button', { name: 'Unstage notes.txt' })).toHaveCount(0)
  await expect(panel.getByRole('region', { name: 'Recent Commits' })).toContainText(
    'change the notes',
  )
  expect(git(folder, 'log', '-1', '--format=%s').trim()).toBe('change the notes')

  // Discarding an untracked file asks first.
  const discard = panel.getByRole('button', { name: 'Discard changes in added.txt' })
  await answerWith(app, 'Cancel')
  await discard.click()
  await expect.poll(async () => (await askedDialogs(app)).length).toBe(1)
  expect(await textOf(join(folder, 'added.txt'))).toBe('brand new\n')
  await answerWith(app, 'Discard Changes')
  await discard.click()
  await expect(discard).toHaveCount(0)
  await expect(panel).toContainText('No changes.')

  await panel.getByRole('textbox', { name: 'New branch name' }).fill('feature/e2e')
  await panel.getByRole('button', { name: 'Create' }).click()
  await expect(statusBar).toContainText('feature/e2e')
  expect(git(folder, 'branch', '--show-current').trim()).toBe('feature/e2e')
  expect(errors).toEqual([])
})

test('runs no Git in an untrusted repository until it is trusted', async ({
  planeto: { app, page, errors },
  sandbox,
}) => {
  const folder = await sandbox.folder('repo', { 'notes.txt': 'old line\n' })
  initRepository(folder)
  git(folder, 'config', 'alias.st', 'status')
  await writeFile(join(folder, 'notes.txt'), 'new line\n', 'utf8')

  await openFolder(app, page, folder, 'repo')
  await showView(page, 'Source Control')
  const panel = sidebar(page).getByRole('group', { name: 'Source Control' })
  const statusBar = page.getByRole('contentinfo', { name: 'Status Bar' })
  await expect(panel.getByRole('heading', { name: 'Git has not been run' })).toBeVisible()
  await expect(panel.getByRole('listitem')).toContainText(['alias.st'])
  await expect(statusBar.getByRole('button', { name: /Git: not trusted/ })).toBeVisible()
  await expect(panel).not.toContainText('notes.txt')

  const trust = panel.getByRole('button', { name: 'Trust repository…' })
  await answerWith(app, 'Cancel')
  await trust.click()
  await expect.poll(async () => (await askedDialogs(app)).length).toBe(1)
  await expect(trust).toBeEnabled()
  await expect(panel.getByRole('heading', { name: 'Git has not been run' })).toBeVisible()

  await answerWith(app, 'Trust Repository')
  await trust.click()
  await expect(panel.getByRole('button', { name: 'Stage notes.txt' })).toBeVisible()
  await expect(statusBar).toContainText('1 change')
  expect(errors).toEqual([])
})
