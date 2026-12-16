import { expect, pick, test } from './fixtures'

const grader = (page, name) => page.getByTestId(`grader-option-${name}`)
const row = (page, courseCode) =>
  page.getByRole('row').filter({ has: page.getByRole('cell', { name: courseCode, exact: true }) })

test.describe('as an admin', () => {
  test.beforeEach(async ({ page, loginAs }) => {
    await loginAs('admin', { adminMode: true })
    await page.goto('/')
    await page.getByTestId('nav-courses').click()
    await page.getByTestId('add-course-button').click()
  })

  test('a course can be added only with a name, a code, a Sisu language and credits', async ({ page }) => {
    const confirm = page.getByTestId('add-course-confirm')
    const field = (name) => page.getByTestId(`add-course-${name}`).locator('input')

    await field('name').fill('Testi kurssi')
    await field('code').fill('TKT20042')
    await field('language').fill('fi')
    await field('credits').fill('1,0')
    await expect(confirm).toBeEnabled()

    for (const [name, invalid, valid] of [
      ['name', '', 'Testi kurssi'],
      ['code', '', 'AYTKT12345'],
      ['language', 'se', 'fi'],
      ['language', '', 'fi'],
      ['credits', '', '1,0']
    ]) {
      await test.step(`${name} "${invalid}"`, async () => {
        await field(name).fill(invalid)
        await expect(confirm).toBeDisabled()
        await field(name).fill(valid)
        await expect(confirm).toBeEnabled()
      })
    }

    await test.step('graders and a grade scale are optional', async () => {
      await page.getByTestId('add-course-grader').locator('input').click()
      await grader(page, 'grader').click()
      await page.keyboard.press('Escape')
      await pick(page, 'add-course-grade-scale', 'sis-0-5')
      await expect(confirm).toBeEnabled()
    })
  })

  test('responsible persons from Sisu can be added as graders without Suotar access', async ({ page }) => {
    const picker = page.getByTestId('add-course-grader')
    await page.getByTestId('add-course-name').locator('input').fill('Responsible persons')
    await page.getByTestId('add-course-code').locator('input').fill('TKT20043')
    await page.getByTestId('add-course-language').locator('input').fill('fi')
    await page.getByTestId('add-course-credits').locator('input').fill('5,0')
    await page.getByTestId('fetch-from-sisu').click()

    await test.step('nobody is picked until chosen, not even those who already grade', async () => {
      await expect(picker).toContainText('5 responsible persons found in Sisu')
      await expect(picker).toContainText('Choose who grades this course in Suotar')
      await expect(picker).toHaveAttribute('data-needs-pick')
    })

    await test.step('responsible persons come first, each with their roles', async () => {
      await picker.locator('input').click()
      await expect(page.getByText('Responsible persons in Sisu')).toBeVisible()
      await expect(grader(page, 'Olli Office')).toContainText('administrative-person')
      await expect(grader(page, 'Olli Office')).not.toContainText('Suotar')
      await expect(grader(page, 'Erkki External')).toContainText('No employee number in Sisu')
      await expect(grader(page, 'Erkki External')).toHaveAttribute('aria-disabled', 'true')
      await expect(grader(page, 'Ulla Username')).toContainText('No username in Sisu')
      await expect(grader(page, 'Ulla Username')).toHaveAttribute('aria-disabled', 'true')
      await expect(grader(page, 'Gunnar Grader')).toContainText('responsible-teacher')
      await grader(page, 'Gunnar Grader').click()
      await expect(picker).toContainText('Gunnar Grader')
      await expect(picker).not.toContainText('Choose who grades this course in Suotar')
      await expect(picker).not.toHaveAttribute('data-needs-pick')
    })

    await test.step('the list stays open through picking and unpicking', async () => {
      await grader(page, 'Tiina Teacher').click()
      await expect(picker).toContainText('Tiina Teacher')
      await grader(page, 'Tiina Teacher').click()
      await expect(picker).not.toContainText('Tiina Teacher')
      await grader(page, 'Tiina Teacher').click()
      await expect(picker).toContainText('Tiina Teacher')
      await page.keyboard.press('Escape')
      await page.getByTestId('add-course-confirm').click()
      await expect(row(page, 'TKT20043')).toContainText('Tiina Teacher')
      await expect(row(page, 'TKT20043')).not.toContainText('Olli Office')
    })

    await test.step('editing the picker keeps graders who have no grader role', async () => {
      await page.getByTestId('TKT20043-edit-button').click()
      await expect(page.getByTestId('edit-course-grader')).toContainText('Tiina Teacher')
      await page
        .getByTestId('edit-course-grader')
        .getByRole('button', { name: 'grader', exact: true })
        .locator('svg')
        .click()
      await page.getByTestId('edit-course-confirm').click()
      await expect(row(page, 'TKT20043')).toContainText('Tiina Teacher')
    })

    await test.step('closing with Esc does not leak the fetched list into another course', async () => {
      await page.getByTestId('TKT20043-edit-button').click()
      await page.getByTestId('fetch-graders').click()
      await expect(page.getByTestId('edit-course-grader')).toContainText('responsible persons found in Sisu')
      await page.keyboard.press('Escape')
      await page.getByTestId('TKT10003-edit-button').click()
      const other = page.getByTestId('edit-course-grader')
      await expect(other).toBeVisible()
      await expect(other).not.toContainText('Tiina Teacher')
      await expect(other).not.toContainText('responsible persons found in Sisu')
    })
  })

  test('a new course is filled from Sisu by its code, replacing what was typed', async ({ page }) => {
    const field = (name) => page.getByTestId(`add-course-${name}`).locator('input')
    const fetch = page.getByTestId('fetch-from-sisu')

    await expect(fetch).toBeDisabled()
    await field('code').fill('TKT20045')
    await field('language').fill('en')
    await fetch.click()

    await expect(field('name')).toHaveValue('Tietokantojen perusteet')
    await expect(field('language')).toHaveValue('fi')
    await expect(field('credits')).toHaveValue('5')
    await expect(field('grade-scale')).toHaveValue('sis-0-5')
    await expect(page.getByTestId('add-course-grader')).toContainText('responsible persons found in Sisu')
    await expect(page.getByTestId('add-course-grader')).toHaveAttribute('data-needs-pick')

    await test.step('fetching again replaces everything, picked graders included', async () => {
      await field('grader').click()
      await grader(page, 'Gunnar Grader').click()
      await page.keyboard.press('Escape')
      await field('code').fill('TKT20044')
      await fetch.click()
      await expect(field('name')).toHaveValue('Individual studies')
      await expect(field('language')).toHaveValue('en')
      await expect(field('credits')).toHaveValue('10')
      await expect(field('grade-scale')).toHaveValue('sis-hyl-hyv')
      await expect(page.getByTestId('add-course-grader')).toHaveAttribute('data-needs-pick')
    })

    await field('code').fill('TKT20045')
    await fetch.click()
    await expect(field('name')).toHaveValue('Tietokantojen perusteet')
    await page.getByTestId('add-course-confirm').click()

    await expect(row(page, 'TKT20045')).toContainText('Tietokantojen perusteet')
    await expect(row(page, 'TKT20045')).not.toContainText('grader')
  })
})

test('a KOPA user manages KOPA courses, adding graders found in Sisu', async ({ page, loginAs }) => {
  await test.step('a grader has no courses page', async () => {
    await loginAs('grader')
    await page.goto('/')
    await expect(page.getByTestId('copypaste')).toBeVisible()
    await expect(page.getByTestId('nav-courses')).toHaveCount(0)
  })

  await test.step('an admin makes a course with completions KOPA', async () => {
    await loginAs('admin', { adminMode: true })
    await page.goto('/')
    await page.getByTestId('nav-courses').click()
    await page.getByTestId('TKT10005-edit-button').click()
    await page.getByTestId('check-is-kopa-course').click()
    await page.getByTestId('edit-course-confirm').click()
    await expect(row(page, 'TKT10005')).toBeVisible()
  })

  await loginAs('kopa')
  await page.goto('/')
  await page.getByTestId('nav-courses').click()

  await test.step('sees only KOPA courses, with the admin-only switches hidden', async () => {
    await expect(row(page, 'TKT10005')).toBeVisible()
    await expect(row(page, 'TKT10003')).toHaveCount(0)
    await expect(page.getByRole('columnheader', { name: 'New Mooc Course' })).toHaveCount(0)
    await expect(row(page, 'TKT10005').getByTestId('delete-course-button')).toBeDisabled()
    await page.getByTestId('TKT10005-edit-button').click()
    await expect(page.getByTestId('edit-course-code').locator('input')).toBeDisabled()
    await expect(page.getByTestId('check-is-kopa-course')).toHaveCount(0)
    await expect(page.getByText('Use as erilliskirjaus')).toHaveCount(0)
    await expect(page.getByText('Use new mooc platform')).toHaveCount(0)
    await page.keyboard.press('Escape')
  })

  await test.step('adds a course with a responsible person and someone searched from Sisu as graders', async () => {
    await page.getByTestId('add-course-button').click()
    const field = (name) => page.getByTestId(`add-course-${name}`).locator('input')
    await field('code').fill('TKT20044')

    await field('grader').click()
    await expect(page.getByText('Type at least 3 characters to search by name, username or email')).toBeVisible()
    await field('code').click()

    await page.getByTestId('fetch-from-sisu').click()
    await expect(field('name')).toHaveValue('Individual studies')
    await expect(field('language')).toHaveValue('en')
    await expect(field('grade-scale')).toHaveValue('sis-hyl-hyv')
    // A credit range in Sisu fills the KOPA range, and its maximum the default credits
    await expect(page.getByTestId('course-min-credits').locator('input')).toHaveValue('1')
    await expect(page.getByTestId('course-max-credits').locator('input')).toHaveValue('10')
    await expect(field('credits')).toHaveValue('10')
    await expect(page.getByTestId('add-course-credits')).toContainText('1–10 op in Sisu')

    await field('grader').click()
    await grader(page, 'Gunnar Grader').click()
    await field('grader').fill('saara sij')
    await expect(page.getByText('Others in Sisu')).toBeVisible()
    await expect(grader(page, 'Saara Sijainen')).toContainText('saara · saara@helsinki-cypress-test.com')
    await grader(page, 'Saara Sijainen').click()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('add-course-grader')).toContainText('Saara Sijainen')
    await page.getByTestId('add-course-confirm').click()
    await expect(row(page, 'TKT20044')).toContainText('grader')
    await expect(row(page, 'TKT20044')).toContainText('Saara Sijainen')
  })

  await test.step('deletes a course without completions', async () => {
    await row(page, 'TKT20044').getByTestId('delete-course-button').click()
    await page.getByTestId('confirm-course-deletion-button').click()
    await expect(row(page, 'TKT20044')).toHaveCount(0)
  })
})
