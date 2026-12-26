import packageJson from '../../package.json' with { type: 'json' }
import { expect, test } from './app'

const current = `Version ${packageJson.version}`
// A dated changelog section adds the date to the heading.
const currentHeading = new RegExp(`^${current.replaceAll('.', '\\.')}( · .+)?$`)

test('shows the release history in the notification centre and in the settings', async ({
  planeto: { page, errors },
}) => {
  await page.getByRole('button', { name: 'Notifications and updates' }).click()
  const centre = page.getByRole('dialog', { name: 'Notifications and updates' })
  await expect(centre).toBeFocused()
  await centre.getByRole('button', { name: 'Release history' }).click()
  await expect(centre.getByText(currentHeading)).toBeVisible()
  await expect(centre.getByText('New features', { exact: true }).first()).toBeVisible()
  // Older versions are listed, closed until asked for.
  const first = centre.getByText('Monaco editor with tabs and a command palette.')
  await expect(first).toBeHidden()
  await centre.getByText('Version 0.1.0').click()
  await expect(first).toBeVisible()
  // Not every version has fixes, 0.2.1 does.
  const fixes = centre.getByText('Fixes', { exact: true })
  await centre.getByText('Version 0.2.1').click()
  await expect(fixes.filter({ visible: true }).first()).toBeVisible()

  await centre.getByRole('button', { name: 'Update settings' }).click()
  await expect(page.getByText('Release history', { exact: true })).toBeVisible()
  await expect(page.getByText(currentHeading)).toBeVisible()
  expect(errors).toEqual([])
})
