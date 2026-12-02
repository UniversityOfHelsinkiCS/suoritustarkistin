import { expect, pick, test } from './fixtures'

test('an admin creates, edits and deletes a job', async ({ page, loginAs }) => {
  await loginAs('admin', { adminMode: true })
  await page.goto('/')
  await page.getByTestId('nav-automated-reports').click()

  const job = page.getByTestId('job-TKT10002')

  await test.step('creates', async () => {
    await page.getByTestId('add-job-button').click()
    await page.getByTestId('add-job-schedule').fill('0 0 * * *')
    await pick(page, 'add-job-course', 'Ohjelmoinnin perusteet (TKT10002)')
    await pick(page, 'add-job-grader', 'grader')
    await page.getByTestId('add-job-active').click()
    await page.getByTestId('add-job-confirm').click()

    await expect(job).toContainText('0 0 * * *')
    await expect(job).toContainText('Ohjelmoinnin perusteet')
    await expect(job).toContainText('grader')
  })

  await test.step('edits', async () => {
    await page.getByTestId('edit-job').click()
    await page.getByTestId('edit-job-schedule').locator('input').fill('0 0 1 1 1')
    await page.getByTestId('edit-job-active').click()
    await page.getByTestId('edit-job-confirm').click()

    await expect(job).toContainText('0 0 1 1 1')
  })

  await test.step('deletes', async () => {
    await page.getByTestId('delete-job-TKT10002').click()
    await page.getByTestId('delete-job-confirm').click()

    await expect(job).toHaveCount(0)
  })
})
