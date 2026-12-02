import { test as base, expect } from '@playwright/test'

import { testUsers } from '../utils/common'

// The fake Shibboleth user the client reads from localStorage and forwards as headers
const USERS = Object.fromEntries(
  testUsers.map(({ uid, employeeId, name, email }) => [
    uid,
    { uid, employeeNumber: String(employeeId), givenName: name, mail: email, sn: uid }
  ])
)
USERS['non-employee'] = { uid: 'non-employee' }

// The same user as request headers, for calls that skip the client
export const headersFor = (uid) => {
  const { employeeNumber, givenName, mail, sn } = USERS[uid]
  return Object.fromEntries(
    Object.entries({ uid, employeenumber: employeeNumber, givenname: givenName, mail, sn }).filter(
      ([, value]) => value !== undefined
    )
  )
}

export const test = base.extend({
  // Which /api/seed route resets the database before each test
  seed: ['all', { option: true }],

  reseed: [
    async ({ request, seed }, use) => {
      expect((await request.get(`/api/seed/${seed}`)).ok()).toBe(true)
      await use()
    },
    { auto: true }
  ],

  // Takes effect on the next navigation. A later call wins, so a test can switch users.
  loginAs: async ({ page }, use) => {
    await use(async (uid, { adminMode = false } = {}) => {
      await page.addInitScript(
        ([user, admin]) => {
          localStorage.setItem('fakeUser', user)
          localStorage.setItem('adminmode', String(admin))
        },
        [JSON.stringify(USERS[uid]), adminMode]
      )
    })
  }
})

// Makes `uid` a grader of the course, through the API rather than the courses page
export const assignGrader = async (request, courseCode, uid) => {
  const asAdmin = { headers: headersFor('admin') }
  const course = (await (await request.get('/api/courses', asAdmin)).json()).find((c) => c.courseCode === courseCode)
  const user = (await (await request.get('/api/users', asAdmin)).json()).find((u) => u.uid === uid)
  const response = await request.put(`/api/courses/${course.id}`, {
    ...asAdmin,
    data: { ...course, graders: [user.id] }
  })
  expect(response.ok()).toBe(true)
}

// MUI Autocomplete: open the control, then pick from the listbox it renders in a portal
export const pick = async (page, testId, option) => {
  await page.getByTestId(testId).locator('input').click()
  await page.getByRole('option', { name: option }).click()
}

export { expect }
