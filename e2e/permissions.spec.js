import { expect, headersFor, test } from './fixtures'

test('a user with an employee number but no grader role is told who to ask for access', async ({ page, loginAs }) => {
  await loginAs('regular')
  await page.goto('/')

  await expect(page).toHaveURL(/\/unauthorized/)
  await expect(page.getByTestId('nav-new-report')).toBeDisabled()
  await expect(page.getByTestId('nav-reports')).toBeDisabled()
  await expect(page.getByText('Your account has been created.')).toBeVisible()
  await expect(page.getByText('you must send an email')).toBeVisible()
})

test('a user without an employee number is told the service is for employees only', async ({ page, loginAs }) => {
  await loginAs('non-employee')
  await page.goto('/')

  await expect(page.getByText('This service is for employees only.')).toBeVisible()
  await expect(page.getByText('To use the service, you need to have an employee number.')).toBeVisible()
})

test('an admin in admin mode sees the admin pages', async ({ page, loginAs }) => {
  await loginAs('admin', { adminMode: true })
  await page.goto('/')

  await expect(page.getByTestId('copypaste')).toBeVisible()
  await expect(page.getByTestId('nav-users')).toBeVisible()
  await expect(page.getByTestId('nav-automated-reports')).toBeVisible()
  await page.getByTestId('nav-tools').click()
  await expect(page.getByTestId('nav-sandbox')).toBeVisible()
})

test('a grader sees none of the admin pages', async ({ page, loginAs }) => {
  await loginAs('grader')
  await page.goto('/')

  await expect(page.getByTestId('copypaste')).toBeVisible()
  for (const testId of ['nav-tools', 'adminmode-enable', 'nav-users', 'nav-automated-reports', 'nav-sandbox']) {
    await expect(page.getByTestId(testId)).toHaveCount(0)
  }
})

test('a grader can pick only themselves as the grader, and starts with it picked', async ({ page, loginAs }) => {
  await loginAs('grader')
  await page.goto('/')

  const picker = page.getByTestId('grader-selection').locator('input')
  await expect(picker).toHaveValue('grader')
  await picker.click()
  await expect(page.getByRole('option')).toHaveText(['grader'])
})

test('a grader sees exactly the reports they are the grader of', async ({ page, loginAs }) => {
  await loginAs('grader')
  await page.goto('/')
  await page.getByTestId('nav-reports').click()
  await page.getByTestId('sis-reports-tab').click()

  for (const course of ['TKT200012', 'TKT10005', 'TKT10003']) {
    await expect(page.getByTestId(`report-${course}`)).toBeVisible()
  }
  for (const course of ['TKT10002', 'TKT21018', 'CSM14113', 'TKT200011']) {
    await expect(page.getByTestId(`report-${course}`)).toHaveCount(0)
  }
})

test('a user without the grader role cannot post completions', async ({ request }) => {
  const response = await request.post('/api/sis_raw_entries', {
    headers: headersFor('regular'),
    data: {
      courseId: 2,
      graderId: 2,
      date: '2020-12-30T09:00:00.900Z',
      data: [{ studentId: '011000002', grade: '2', credits: '2', language: 'en', course: '' }]
    }
  })

  expect(response.status()).toBe(401)
})
