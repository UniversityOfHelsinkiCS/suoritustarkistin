import { expect, pick, test } from './fixtures'

// Which rows are valid is up to the shared validators; this checks the form acts on the verdict.

test('a report can be sent only once it has a course, a grader, a date and valid rows', async ({ page, loginAs }) => {
  await loginAs('admin', { adminMode: true })
  await page.goto('/')
  await page.getByTestId('copypaste').click()

  const send = page.getByTestId('confirm-sending-button')
  const rows = page.getByTestId('paste-field')
  await expect(send).toBeDisabled()

  await test.step('not without a course', async () => {
    await rows.fill('010000003;2;5;fi\n011000002;2;2,0\n011100009;2\n011110002;2;;fi')
    await page.locator('#date-picker').fill('12.7.2020')
    await pick(page, 'grader-selection', 'grader')
    await expect(send).toBeDisabled()
  })

  await test.step('enabled once the course is picked', async () => {
    await pick(page, 'course-selection', 'Tietorakenteet ja algoritmit I (TKT200011)')
    await expect(send).toBeEnabled()
  })

  await test.step('not with an invalid row', async () => {
    await rows.fill('010000003;7;5;fi\n011000002;2;2,0')
    await expect(send).toBeDisabled()
  })

  await test.step('enabled again once the row is fixed', async () => {
    await rows.fill('010000003;2;5;fi\n011000002;2;2,0')
    await expect(send).toBeEnabled()
  })

  await test.step('not without rows', async () => {
    await rows.fill('')
    await expect(send).toBeDisabled()
  })
})
