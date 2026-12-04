import { assignGrader, expect, pick, test } from './fixtures'

const fillReport = async (page, { rows, course, grader }) => {
  await page.getByTestId('paste-field').fill(rows)
  await page.locator('#date-picker').fill('30.12.2020')
  if (grader) await pick(page, 'grader-selection', grader)
  await pick(page, 'course-selection', course)
  await page.getByTestId('confirm-sending-button').click()
}

test.describe('completions', () => {
  test.use({ seed: 'no-entries' })

  test('a grader reports a completion on their course and sees it sent to Sisu', async ({ page, request, loginAs }) => {
    await assignGrader(request, 'TKT10002', 'grader')
    await loginAs('grader')
    await page.goto('/')

    await fillReport(page, { rows: '014979622;0;', course: 'Ohjelmoinnin perusteet (TKT10002)' })

    const confirmation = page.getByTestId('confirm-entries-table')
    await expect(confirmation.locator(':scope > *')).toHaveCount(1)
    await expect(confirmation).toContainText('014979622')
    await expect(confirmation).toContainText('Ohjelmoinnin perusteet')
    // Moved to the day the fixture study right starts, as Sisu refuses one dated before it
    await expect(confirmation).toContainText('21.10.2021')

    await page.getByTestId('confirm-entries-send').click()
    await page.getByTestId('confirm-entries-send-confirm').click()

    const report = page.getByTestId('report-TKT10002')
    await expect(report).toContainText('SENT TO SISU')
    for (const status of ['NOT SENT', 'ERROR(S)', 'MISSING ENROLLMENT']) {
      await expect(report).not.toContainText(status)
    }
    await expect(page.getByTestId('report-student-number')).toHaveText('014979622')
    await expect(page.getByTestId('report-sent')).toHaveText(/^\d{2}\.\d{2}\.\d{4}$/)
  })

  test('a grader removes a row before approving the report', async ({ page, request, loginAs }) => {
    await assignGrader(request, 'TKT10002', 'grader')
    await loginAs('grader')
    await page.goto('/')

    await fillReport(page, { rows: '014979622;0;\n015448314;3', course: 'Ohjelmoinnin perusteet (TKT10002)' })

    const confirmation = page.getByTestId('confirm-entries-table')
    await expect(confirmation.getByRole('row')).toHaveCount(2)
    await confirmation
      .getByRole('row')
      .filter({ hasText: '014979622' })
      .getByRole('button', { name: 'Remove from the report' })
      .click()
    await expect(confirmation.getByRole('row')).toHaveCount(1)
    await expect(confirmation).toContainText('015448314')

    await page.getByTestId('confirm-entries-send-missing-enrolment').click()

    await expect(page.getByTestId('report-student-number')).toHaveText('015448314')
  })

  test('cancelling the confirmation deletes the report', async ({ page, loginAs }) => {
    await loginAs('admin', { adminMode: true })
    await page.goto('/')

    await fillReport(page, { rows: '014979622;0;', course: 'Ohjelmoinnin perusteet (TKT10002)', grader: 'grader' })
    await page.getByTestId('confirm-entries-cancel').click()

    await page.goto('/reports')
    await expect(page.getByText('No reports found')).toBeVisible()
  })

  test('a completion without an enrolment is held back from Sisu', async ({ page, loginAs }) => {
    await loginAs('admin', { adminMode: true })
    await page.goto('/')

    await fillReport(page, { rows: '015448314;3', course: 'Ohjelmoinnin jatkokurssi (TKT10003)', grader: 'grader' })

    const confirmation = page.getByTestId('confirm-entries-table')
    await expect(confirmation.locator(':scope > *')).toHaveCount(1)
    await expect(confirmation).toContainText('Missing enrollment')
    await expect(confirmation).toContainText('015448314')
    await expect(confirmation).toContainText('30.12.2020')

    await page.getByTestId('confirm-entries-send-missing-enrolment').click()

    const report = page.getByTestId('report-TKT10003')
    await expect(report).toContainText('NOT SENT')
    await expect(report).toContainText('1 MISSING ENROLLMENT')
  })
})

test('an erilliskirjaus is confirmed and sent to Sisu with its study right', async ({ page, loginAs }) => {
  await loginAs('admin', { adminMode: true })
  await page.goto('/')
  await page.getByTestId('copypaste-erilliskirjaus').click()

  await fillReport(page, { rows: '015448314;hyv', course: 'Versionhallinta (TKT21015)', grader: 'grader' })

  const confirmation = page.getByTestId('confirm-entries-table')
  await expect(confirmation.locator(':scope > *')).toHaveCount(1)
  await expect(confirmation).toContainText('015448314')
  await expect(confirmation).toContainText('01.08.2021')
  await expect(confirmation).toContainText('Erilliskirjaus')

  await page.getByTestId('confirm-entries-send').click()
  await page.getByTestId('confirm-entries-send-confirm').click()

  await expect(page.getByTestId('report-TKT21015')).toContainText('SENT TO SISU')
  const row = page.getByTestId('report-table-row-015448314')
  await row.getByTestId('entry-accordion').click()
  await expect(row.getByTestId('entry-accordion')).toContainText('Erilliskirjaus (TKT21015)')
  await expect(row.getByTestId('report-course-content')).toContainText('Study right id')
})
