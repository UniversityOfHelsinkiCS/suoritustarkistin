/**
 * A grader's report, from POST /api/sis_raw_entries to the entries it leaves: which realisation
 * a completion lands on, which completions wait in enrolment limbo, and which are refused.
 */
const { test, before, after, beforeEach, describe } = require('node:test')
const assert = require('node:assert')

const {
  connectDatabase,
  disconnectDatabase,
  truncateDatabase,
  importer,
  startImporter,
  stopImporter,
  startFullApp,
  stopApp,
  request
} = require('../test/helpers')

const db = require('@server/models')

const STUDENT_NUMBER = '011000002'
const PERSON_ID = 'hy-hlo-student'
const CODE = 'TKT10001'
const DATE = '2026-05-22T09:00:00.000Z'

const GRADES = {
  'sis-0-5': [0, 1, 2, 3, 4, 5].map((n) => ({
    localId: String(n),
    passed: n > 0,
    numericCorrespondence: n,
    abbreviation: { fi: String(n), en: String(n) },
    name: { fi: String(n), en: String(n) }
  }))
}

const realisation = (id, startDate, endDate) => ({
  id: `otm-enrolment-${id}`,
  personId: PERSON_ID,
  studyRightId: 'sr-1',
  courseUnitId: 'hy-CU-1',
  assessmentItemId: `hy-AI-${id}`,
  courseUnitRealisationId: `cur-${id}`,
  enrolmentDateTime: '2025-01-10T09:00:00.000Z',
  state: 'ENROLLED',
  assessmentItem: { credits: { min: 5, max: 5 }, gradeScaleId: 'sis-0-5' },
  courseUnitRealisation: { name: { fi: id }, activityPeriod: { startDate, endDate } },
  courseUnit: { credits: { min: 5, max: 5 }, gradeScaleId: 'sis-0-5', code: CODE }
})

const answerImporter = ({
  students = [{ id: PERSON_ID, studentNumber: STUDENT_NUMBER, firstNames: 'Anna', lastName: 'Opiskelija' }],
  enrolments = [],
  attainments = []
} = {}) =>
  importer.respondByPath({
    '/students': students,
    '/employees': (req) => [{ id: 'hy-hlo-grader', employeeNumber: req.url.split('/').pop() }],
    '/grades': GRADES,
    // One row per pair asked about, as importer-db-api answers
    '/suotar/enrolments': (req) => req.parsedBody.map(({ personId, code }) => ({ personId, code, enrolments })),
    '/suotar/study-rights-by-person': [],
    '/suotar/study-rights': [
      {
        id: 'sr-1',
        personId: PERSON_ID,
        valid: { startDate: '2020-08-01', endDate: '2030-07-31' },
        grantDate: '2020-08-01'
      }
    ],
    '/suotar/attainments': [{ studentNumber: STUDENT_NUMBER, courseCode: CODE, attainments }],
    '/suotar/course-units': {}
  })

const headersFor = ({ employeeId, uid }) => ({ employeenumber: employeeId, uid, givenname: uid, sn: uid })

let admin
let grader
let course

before(async () => {
  await connectDatabase()
  await startImporter()
  await startFullApp()
})
after(async () => {
  await stopApp()
  await stopImporter()
  await disconnectDatabase()
})
beforeEach(async () => {
  await truncateDatabase()
  importer.reset()
  admin = await db.users.create({ name: 'admin', uid: 'admin', employeeId: '7001', isAdmin: true })
  grader = await db.users.create({ name: 'grader', uid: 'grader', employeeId: '7002', isGrader: true })
  course = await db.courses.create({ name: 'Intro', courseCode: CODE, language: 'fi', credits: '5,0' })
  await grader.addCourse(course)
})

const report = (row = {}) =>
  request('POST', '/api/sis_raw_entries', {
    headers: headersFor(grader),
    body: {
      courseId: course.id,
      graderId: grader.employeeId,
      date: DATE,
      data: [{ studentId: STUDENT_NUMBER, grade: '3', course: '', ...row }]
    }
  })

const theEntry = async () => {
  const entries = await db.entries.findAll()
  assert.equal(entries.length, 1)
  return entries[0]
}

describe('the realisation a completion is registered on', () => {
  test('is the one running on the completion date', async () => {
    answerImporter({
      enrolments: [
        realisation('spring-2025', '2025-01-01', '2025-05-31'),
        realisation('current', '2026-01-01', '2026-06-30')
      ]
    })

    const { status, body } = await report()

    assert.equal(status, 200, JSON.stringify(body))
    const entry = await theEntry()
    assert.equal(entry.courseUnitRealisationId, 'cur-current')
    assert.equal(entry.assessmentItemId, 'hy-AI-current')
    assert.equal(entry.gradeId, '3')
    assert.equal(entry.verifierPersonId, 'hy-hlo-grader', "the grader's own Sisu person accepts it")
  })

  test('is the one that ended last, when none is running', async () => {
    answerImporter({
      enrolments: [
        realisation('autumn-2025', '2025-09-01', '2025-12-31'),
        realisation('spring-2025', '2025-01-01', '2025-05-31')
      ]
    })

    await report()

    assert.equal((await theEntry()).courseUnitRealisationId, 'cur-autumn-2025')
  })

  test('is the nearest upcoming one, when none had started by the completion date', async () => {
    answerImporter({
      enrolments: [
        realisation('spring-2027', '2027-01-01', '2027-05-31'),
        realisation('autumn-2026', '2026-09-01', '2026-12-31')
      ]
    })

    await report()

    assert.equal((await theEntry()).courseUnitRealisationId, 'cur-autumn-2026')
  })
})

test('a completion without an enrolment waits in enrolment limbo rather than being refused', async () => {
  answerImporter({ enrolments: [] })

  const { status, body } = await report()

  assert.equal(status, 200, JSON.stringify(body))
  assert.equal(body.isMissingEnrollment, true)
  const entry = await theEntry()
  assert.equal(entry.courseUnitRealisationId, null)
  assert.equal(entry.personId, PERSON_ID)
})

describe('a report is refused, and nothing written, for', () => {
  const running = [realisation('current', '2026-01-01', '2026-06-30')]
  const identical = {
    attainmentDate: '2026-05-22T00:00:00.000Z',
    credits: 5,
    misregistration: false,
    grade: { passed: true, numericCorrespondence: 3, name: { en: '3' }, localId: '3' }
  }

  for (const [why, sisu, row, reason] of [
    ['a student Sisu does not know', { students: [], enrolments: running }, {}, 'STUDENT_NOT_FOUND'],
    ['credits outside the course unit range', { enrolments: running }, { credits: '10' }, 'INVALID_CREDITS'],
    ['a grade not on the scale of the enrolment', { enrolments: running }, { grade: 'Hyv.' }, 'INVALID_GRADE'],
    ['a completion Sisu already holds', { enrolments: running, attainments: [identical] }, {}, 'DUPLICATE_COMPLETION']
  ]) {
    test(why, async () => {
      answerImporter(sisu)

      const { status, body } = await report(row)

      assert.equal(status, 400, JSON.stringify(body))
      assert.deepEqual(
        body.failed.map((failure) => failure.reason),
        [reason]
      )
      assert.equal(await db.raw_entries.count(), 0)
      assert.equal(await db.entries.count(), 0)
    })
  }
})

test('an admin refresh moves a completion out of limbo once its enrolment appears', async () => {
  answerImporter({ enrolments: [] })
  await report()
  const [limbo] = await db.entries.findAll()

  answerImporter({ enrolments: [realisation('current', '2026-01-01', '2026-06-30')] })
  const { status, body } = await request('POST', '/api/refresh_sis_enrollments', { headers: headersFor(admin) })

  assert.equal(status, 200, JSON.stringify(body))
  assert.equal(body.amount, 1)
  const entries = await db.entries.findAll({ where: { rawEntryId: limbo.rawEntryId } })
  assert.equal(entries.length, 1, 'the limbo entry is completed, not joined by a second one')
  assert.equal(entries[0].courseUnitRealisationId, 'cur-current')
})
