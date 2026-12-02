import { expect, test } from './fixtures'

test.beforeEach(async ({ page, loginAs }) => {
  await loginAs('admin', { adminMode: true })
  await page.goto('/')
  await page.getByTestId('nav-users').click()
})

test('an admin adds a grader, who can then be picked as the grader of a report', async ({ page }) => {
  await page.getByTestId('add-user-button').click()
  await page.getByTestId('add-email').fill('second-grader@test.com')
  await page.getByTestId('add-user-id').fill('secondGrader')
  await page.getByTestId('add-employee-number').fill('4444')
  await page.getByTestId('add-user-name').fill('secondGrader')
  await page.getByTestId('check-is-grader').click()
  await page.getByTestId('add-user-confirm').click()
  await expect(page.getByTestId('user-grid')).toContainText('secondGrader')

  await page.goto('/')
  await page.getByTestId('grader-selection').locator('input').click()
  await expect(page.getByRole('option')).toHaveText(['grader', 'secondGrader'])
})

test('an admin changes the roles and details of a user', async ({ page }) => {
  await test.step('grants and removes admin', async () => {
    await page.getByTestId('regular-not-admin').click()
    await page.getByTestId('grant-admin-confirm').click()
    await page.getByTestId('regular-is-admin').click()
    await page.getByTestId('remove-admin-confirm').click()
    await expect(page.getByTestId('regular-not-admin')).toBeVisible()
  })

  await test.step('grants grader', async () => {
    await page.getByTestId('regular-not-grader').click()
    await page.getByTestId('grant-grader-confirm').click()
    await expect(page.getByTestId('regular-is-grader')).toBeVisible()
  })

  await test.step('renames', async () => {
    await page.getByTestId('regular-edit').click()
    await page.getByTestId('add-user-id').fill('regularedited')
    await page.getByTestId('add-user-confirm').click()
    await expect(page.getByTestId('user-grid')).toContainText('regularedited')
  })
})

test('an admin deletes a user', async ({ page }) => {
  await page.getByTestId('regular-delete').click()
  await page.getByTestId('delete-user-confirm').click()

  await expect(page.getByTestId('regular-delete')).toHaveCount(0)
  await expect(page.getByTestId('user-grid')).toContainText('grader')
})
