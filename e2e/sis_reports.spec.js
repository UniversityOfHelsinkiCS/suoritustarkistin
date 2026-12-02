import { expect, pick, test } from './fixtures'

const openReports = async (page) => {
  await page.goto('/')
  await page.getByTestId('nav-reports').click()
  await page.getByTestId('sis-reports-tab').click()
}

test('a report shows the data of its entries', async ({ page, loginAs }) => {
  await loginAs('admin', { adminMode: true })
  await openReports(page)

  await page.getByTestId('report-TKT10002').click()
  await expect(page.getByTestId('entry-accordion').first()).toContainText('Ohjelmoinnin perusteet (TKT10002)')
  await page.getByTestId('report-table-row-011111111').getByTestId('entry-accordion').click()

  const row = page.getByTestId('report-table-row-011111111')
  await expect(row.getByTestId('report-student-number')).toHaveText('011111111')
  await expect(row.getByTestId('report-completionDate')).toHaveText('09.08.2021')
  await expect(row.getByTestId('report-completionLanguage')).toHaveText('fi')
  await expect(row.getByTestId('report-entry-grade')).toHaveText('1')
  await expect(row.getByTestId('report-courseUnitRealisationName-1')).toContainText('courseUnitRealisationName-fi-1')

  const content = row.getByTestId('report-course-content')
  for (const value of [
    'entryPersonId',
    'entryCourseUnitId',
    'entryCourseUnitRealisationId',
    'Assessment item ID',
    'entryAssessmentItemId',
    'Grader ID',
    'entryVerifierpersonId',
    'sis-0-5'
  ]) {
    await expect(content).toContainText(value)
  }
})

test('admin mode shows every report, and outside it an admin sees only their own', async ({ page, loginAs }) => {
  await loginAs('admin')
  await openReports(page)

  const reports = page.getByTestId('reports-list').locator(':scope > *')
  await expect(reports).toHaveCount(4)
  await expect(page.getByTestId('report-TKT10002')).toBeVisible()

  await page.getByTestId('nav-tools').click()
  await page.getByTestId('adminmode-enable').click()
  await page.keyboard.press('Escape')
  await expect(reports).toHaveCount(7)
})

test('reports can be filtered by course', async ({ page, loginAs }) => {
  await loginAs('admin', { adminMode: true })
  await openReports(page)

  await pick(page, 'course-filter', 'Ohjelmoinnin perusteet (TKT10002)')

  const reports = page.getByTestId('reports-list').locator(':scope > *')
  await expect(reports).toHaveCount(1)
  await expect(page.getByTestId('report-TKT10002')).toBeVisible()
})

test('reports can be filtered by student number, highlighting the student', async ({ page, loginAs }) => {
  await loginAs('admin', { adminMode: true })
  await openReports(page)

  const filter = page.getByTestId('student-filter').locator('input')
  await filter.fill('011111112')
  await expect(page.getByText('No reports found')).toBeVisible()

  await filter.fill('011111111')
  await expect(page.getByTestId('reports-list').locator(':scope > *')).toHaveCount(7)

  await page.getByTestId('report-TKT10002').click()
  await expect(page.getByTestId('report-table-row-011111111')).toHaveAttribute('data-highlighted', 'true')
})
