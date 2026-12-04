/**
 * DELETE /api/sis_reports/:id: a grader removes a single completion of their own until it
 * has been sent to Sisu, as when dropping a row before approving a report.
 */
const { test, before, after, beforeEach } = require('node:test')
const assert = require('node:assert')

const {
  connectDatabase,
  disconnectDatabase,
  truncateDatabase,
  startFullApp,
  stopApp,
  request
} = require('../test/helpers')

const db = require('@server/models')

const headersFor = ({ employeeId, uid }) => ({ employeenumber: employeeId, uid, givenname: uid, sn: uid })

let grader
let otherGrader
let courseId

before(async () => {
  await connectDatabase()
  await startFullApp()
})
after(async () => {
  await stopApp()
  await disconnectDatabase()
})
beforeEach(async () => {
  await truncateDatabase()
  grader = await db.users.create({ name: 'grader', uid: 'grader', employeeId: '7002', isGrader: true })
  otherGrader = await db.users.create({ name: 'other', uid: 'other', employeeId: '7004', isGrader: true })
  ;({ id: courseId } = await db.courses.create({
    name: 'TKT90003',
    courseCode: 'TKT90003',
    language: 'fi',
    credits: '5,0',
    gradeScale: 'sis-0-5'
  }))
})

const completion = async ({ graderId = grader.id, type = 'entry', sent = null } = {}) => {
  const rawEntry = await db.raw_entries.create({
    studentNumber: '011000002',
    batchId: 'TKT90003-batch',
    grade: '3',
    credits: '5',
    attainmentDate: new Date(),
    courseId,
    graderId
  })
  const fields = {
    id: `${type}-${rawEntry.id}`,
    personId: 'hy-hlo-1',
    completionDate: new Date(),
    rawEntryId: rawEntry.id,
    sent
  }
  // Enrolled, so it is not held in enrolment limbo
  if (type === 'entry') {
    await db.entries.create({
      ...fields,
      courseUnitId: 'hy-CU-1',
      courseUnitRealisationId: 'cur-1',
      assessmentItemId: 'hy-AI-1'
    })
  } else {
    await db.extra_entries.create({
      ...fields,
      verifierPersonId: 'hy-hlo-grader',
      completionLanguage: 'fi',
      gradeScaleId: 'sis-0-5',
      gradeId: '3',
      courseUnitId: 'hy-CU-1'
    })
  }
  return rawEntry
}

const deleteAs = (user, rawEntry) => request('DELETE', `/api/sis_reports/${rawEntry.id}`, { headers: headersFor(user) })

test('a grader removes their own unsent completion', async () => {
  const kept = await completion()
  const removed = await completion()

  assert.equal((await deleteAs(grader, removed)).status, 200)

  const left = await db.raw_entries.findAll({ attributes: ['id'] })
  assert.deepEqual(
    left.map(({ id }) => id),
    [kept.id]
  )
})

test("a grader may not remove another grader's completion", async () => {
  const rawEntry = await completion({ graderId: otherGrader.id })

  assert.equal((await deleteAs(grader, rawEntry)).status, 401)
  assert.equal(await db.raw_entries.count(), 1)
})

test('a grader may not remove a completion already sent to Sisu', async () => {
  const sentEntry = await completion({ sent: new Date() })
  const sentExtraEntry = await completion({ type: 'extra_entry', sent: new Date() })

  assert.equal((await deleteAs(grader, sentEntry)).status, 401)
  assert.equal((await deleteAs(grader, sentExtraEntry)).status, 401)
  assert.equal(await db.raw_entries.count(), 2)
})
