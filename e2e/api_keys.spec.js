import { expect, test } from './fixtures'

// The endpoints are covered by the node:test suites; what only a browser can see is the form,
// the table, and the token being shown exactly once.

test.use({ seed: 'no-entries' })

test.beforeEach(async ({ page, loginAs }) => {
  await loginAs('admin')
  await page.goto('/api-keys')
})

const createKey = async (page, name) => {
  await page.getByTestId('add-api-key-button').click()
  await page.getByTestId('api-key-name').locator('input').fill(name)
  await page.getByTestId('create-api-key').click()
}

test('creating a key shows the token once and lists the key by its prefix', async ({ page }) => {
  await createKey(page, 'courses.mooc.fi production')

  const shown = page.getByTestId('created-token')
  await expect(shown).toContainText('suotar_')
  await expect(page.getByText('This is the only time it is shown')).toBeVisible()
  const grid = page.getByTestId('api-key-grid')
  await expect(grid).toContainText('courses.mooc.fi production')
  await expect(grid).toContainText('Active')

  const token = (await shown.textContent()).match(/suotar_[A-Za-z0-9_-]+/)[0]
  await page.getByText('Done').click()
  await expect(shown).toHaveCount(0)
  await page.reload()
  await expect(grid).toContainText('courses.mooc.fi production')
  await expect(grid).not.toContainText(token)
})

test('a revoked key is marked revoked and cannot be revoked again', async ({ page }) => {
  await createKey(page, 'to be revoked')
  await page.getByText('Done').click()

  await page.locator('[data-cy^=revoke-api-key-]').click()

  const grid = page.getByTestId('api-key-grid')
  await expect(grid).toContainText('Revoked')
  await expect(page.locator('[data-cy^=revoke-api-key-]')).toHaveCount(0)
})
