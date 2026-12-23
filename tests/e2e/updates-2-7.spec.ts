/// <reference lib="dom" />
import { editorText, expect, openFolder, test } from './workspace'

test.fixme('UPDATE 2: switches language between English and Polish in Settings without restart', async ({
  planeto: { page, errors },
}) => {
  await page.keyboard.press('Control+,')
  const dialog = page.getByRole('dialog', { name: 'Settings & Preferences' })
  await expect(dialog).toBeVisible()

  await dialog.getByRole('combobox', { name: 'Interface Language' }).selectOption('pl')
  await expect(
    page.getByRole('menubar', { name: 'Application Menu' }).getByRole('menuitem', { name: 'Plik' }),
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

test.fixme('UPDATE 3: Planeto Map detects React components via AST, jumps to code and attaches AI chip', async ({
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
    .getByRole('tab', { name: 'Project Map' })
    .click()
  const sidebar = page.locator('#primary-sidebar')
  await expect(sidebar.getByRole('button', { name: 'TopBar', exact: true })).toBeVisible()
  await sidebar.getByRole('button', { name: 'TopBar', exact: true }).click()
  await expect(editorText(page)).toContainText('Hello TopBar')

  await sidebar.getByRole('button', { name: 'Edit with AI: TopBar' }).click()
  await expect(page.locator('#right-sidebar')).toContainText('Design / TopBar')
  expect(errors).toEqual([])
})

test.fixme('UPDATE 4, 5, 6, 7: AI providers, Tasks Kanban, Skills and Music Mini Player work end-to-end', async ({
  planeto: { page, errors },
}) => {
  // UPDATE 4: AI Work modes & Providers in Settings
  await expect(
    page.getByRole('group', { name: 'AI work mode' }).getByRole('button', { name: 'plan' }),
  ).toBeVisible()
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
  await page
    .getByRole('navigation', { name: 'Activity Bar' })
    .getByRole('button', { name: 'Skills', exact: true })
    .click()
  await expect(sidebar).toContainText('React Performance')
  await sidebar.getByRole('button', { name: 'Install' }).first().click()
  await sidebar.getByRole('tab', { name: /Installed/ }).click()
  await sidebar.getByRole('button', { name: 'Use in AI' }).first().click()
  await expect(page.locator('#right-sidebar')).toContainText('Skill: React Performance')

  // UPDATE 7: Planeto Music Mini Player
  await page.getByRole('banner').getByRole('button', { name: 'Planeto Music' }).click()
  const music = page.getByRole('complementary', { name: 'Planeto Music' })
  await expect(music).toBeVisible()
  await music.getByRole('button', { name: 'Platforms' }).click()
  await expect(music).toContainText('Spotify')
  await expect(music).toContainText('Larpify')
  await expect(music).toContainText('YouTube Music')
  await music.getByRole('button', { name: 'Close Planeto Music' }).click()
  await expect(music).toHaveCount(0)

  expect(errors).toEqual([])
})
