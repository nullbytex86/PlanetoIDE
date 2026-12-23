/// <reference lib="dom" />
import { attachSkill } from './app'
import { editorText, expect, openFolder, test } from './workspace'

test('UPDATE 2: switches language between English and Polish in Settings without restart', async ({
  planeto: { page, errors },
}) => {
  await page.keyboard.press('Control+,')
  const dialog = page.getByRole('dialog', { name: 'Settings & Preferences' })
  await expect(dialog).toBeVisible()

  await dialog.getByRole('combobox', { name: 'Interface Language' }).selectOption('pl')
  await expect(
    page.getByRole('menubar', { name: 'Menu aplikacji' }).getByRole('menuitem', { name: 'Plik' }),
  ).toBeVisible()

  // Switch back to English (dialog label itself translated to Polish!)
  const plDialog = page.getByRole('dialog', { name: 'Ustawienia i preferencje' })
  await plDialog.getByRole('combobox', { name: 'Język interfejsu' }).selectOption('en')
  await expect(
    page.getByRole('menubar', { name: 'Application Menu' }).getByRole('menuitem', { name: 'File' }),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  expect(errors).toEqual([])
})

test('UPDATE 3: Planeto Map detects React components via AST, jumps to code and attaches AI chip', async ({
  planeto: { app, page, errors },
  sandbox,
}) => {
  const folder = await sandbox.folder('react-map-app', {
    'src/components/TopBar.tsx':
      'export function TopBar() {\n  return <header>Hello TopBar</header>\n}\n',
    'package.json': '{"name":"react-map-app"}\n',
  })
  await openFolder(app, page, folder, 'react-map-app')

  await page
    .getByRole('tablist', { name: 'Explorer views' })
    .getByRole('tab', { name: 'Dependencies' })
    .click()
  const sidebar = page.locator('#primary-sidebar')
  await expect(sidebar.getByRole('button', { name: 'TopBar', exact: true })).toBeVisible()
  await sidebar.getByRole('button', { name: 'TopBar', exact: true }).click()
  await expect(editorText(page)).toContainText('Hello TopBar')

  await sidebar.getByRole('button', { name: 'Edit with AI: TopBar' }).click()
  await expect(page.locator('#right-sidebar')).toContainText('Design / TopBar')
  expect(errors).toEqual([])
})

test('UPDATE 4, 5, 6, 7: AI providers, Tasks Kanban, Skills and Music Mini Player work end-to-end', async ({
  planeto: { page, errors },
}) => {
  // UPDATE 4: AI providers in Settings
  await page.keyboard.press('Control+,')
  const settings = page.getByRole('dialog', { name: 'Settings & Preferences' })
  await settings.getByRole('button', { name: 'AI & Models' }).click()
  await expect(settings).toContainText('Anthropic Claude')
  await expect(settings).toContainText('OpenAI GPT')
  await expect(settings).toContainText('Google Gemini')
  await expect(settings).toContainText('Ollama (Local)')
  await page.keyboard.press('Escape')

  // UPDATE 5: Planeto Tasks
  await page
    .getByRole('navigation', { name: 'Activity Bar' })
    .getByRole('button', { name: 'To Do', exact: true })
    .click()
  const sidebar = page.locator('#primary-sidebar')
  await sidebar.getByRole('textbox', { name: 'New task title' }).fill('Build awesome TopBar')
  await sidebar.getByRole('textbox', { name: 'New task title' }).press('Enter')
  await expect(sidebar).toContainText('Build awesome TopBar')
  await sidebar.getByRole('button', { name: 'Open Kanban Board' }).click()
  const board = page.getByRole('dialog', { name: 'Planeto Tasks' })
  await expect(board).toBeVisible()
  await expect(board).toContainText('Build awesome TopBar')
  await page.keyboard.press('Escape')

  // UPDATE 6: Planeto Skills
  await attachSkill(page)
  await expect(sidebar).toContainText('React Performance')
  await expect(page.locator('#right-sidebar')).toContainText('Skill: React Performance')

  // UPDATE 7: the player lives in the right sidebar.
  const music = page.locator('#right-sidebar').getByRole('region', { name: 'Spotify' })
  await expect(music).toBeVisible()
  for (const name of ['Previous track', 'Next track', 'Add local audio files']) {
    await expect(music.getByRole('button', { name })).toBeVisible()
  }
  await music.getByRole('button', { name: 'Collapse player' }).click()
  await expect(music.getByRole('button', { name: 'Expand player' })).toBeVisible()

  expect(errors).toEqual([])
})

test('the AI work mode and the Mini Player are reachable from the interface', async ({
  planeto: { page, errors },
}) => {
  const sidebar = page.locator('#right-sidebar')
  const modes = sidebar.getByRole('group', { name: 'AI work mode' }).first()
  await modes.getByRole('button', { name: 'Plan', exact: true }).click()
  await expect(modes.getByRole('button', { name: 'Plan', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )

  await sidebar
    .getByRole('region', { name: 'Spotify' })
    .getByRole('button', { name: 'Mini Player' })
    .click()
  const close = page.getByRole('button', { name: 'Close Planeto Music' })
  await expect(close).toBeVisible()
  await close.click()
  await expect(close).toBeHidden()
  expect(errors).toEqual([])
})
