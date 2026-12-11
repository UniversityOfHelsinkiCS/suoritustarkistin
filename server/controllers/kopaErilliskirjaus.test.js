/**
 * The whole KOPA erilliskirjaus pipeline through the API, as the course form and the report
 * form drive it: a KOPA user fills a new course from Sisu, makes one of its responsible persons
 * the grader, reports an erilliskirjaus in that grader's name and sends it to Sisu.
 */
process.env.SEND_TO_SISU = 'true'

const { test, before, after, beforeEach } = require('node:test')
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
const fixtures = require('../../e2e-importer/data.json')

const STUDENT = fixtures.students.find(({ studentNumber }) => studentNumber === '015448314')
const EMPLOYEE = fixtures.employees.find(({ employeeNumber }) => employeeNumber === '9111111')
const CODE = 'TKT90001'

const headersFor = ({ employeeId, uid }) => ({ employeenumber: employeeId, uid, givenname: uid, sn: uid })

const courseUnit = (id, overrides) => ({
  id,
  code: CODE,
  name: { fi: 'Erillisopinnot', en: 'Separate studies' },
  credits: { min: 1, max: 10 },
  gradeScaleId: 'sis-0-5',
  possibleAttainmentLanguages: ['urn:code:language:fi'],
  validityPeriod: { startDate: '2020-08-01' },
  ...overrides
})

const RESPONSIBLES = {
  [EMPLOYEE.id]: {
    person: {
      id: EMPLOYEE.id,
      employeeNumber: EMPLOYEE.employeeNumber,
      eduPersonPrincipalName: 'teacher@helsinki.fi',
      firstNames: 'Tiina',
      lastName: 'Teacher',
      primaryEmail: 'teacher@helsinki.fi'
    },
    roles: ['urn:code:course-unit-realisation-responsibility-info-type:responsible-teacher']
  }
}

let kopa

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
  kopa = await db.users.create({ name: 'kopa', uid: 'kopa', employeeId: '7001', isKopa: true })
  importer.reset()
  importer.respondByPath({
    '/suotar/course-units': {
      [CODE]: [
        courseUnit('cu-old', {
          gradeScaleId: 'sis-hyl-hyv',
          credits: { min: 5, max: 5 },
          validityPeriod: { startDate: '2017-08-01', endDate: '2020-08-01' }
        }),
        courseUnit('cu-current')
      ]
    },
    [`/suotar/responsibles/${CODE}`]: RESPONSIBLES,
    '/students': [STUDENT],
    '/employees': [EMPLOYEE],
    // The report has no plain entries, but processing them still asks
    '/suotar/enrolments': [],
    '/suotar/study-rights': [],
    '/suotar/study-rights-by-person': fixtures.studyRightsByPeron.filter(({ personId }) => personId === STUDENT.id),
    '/grades': fixtures.grades,
    '/suotar/send/course-unit-attainment': []
  })
})

const asKopa = (method, path, body) => request(method, path, { headers: headersFor(kopa), body })

test('a KOPA course filled from Sisu takes an erilliskirjaus all the way to Sisu', async () => {
  // The course form: fetch from Sisu, then pick a responsible person without Suotar access
  const sisu = await asKopa('GET', `/api/courses/${CODE}/sisu`)
  assert.equal(sisu.status, 200)
  assert.deepEqual(sisu.body, {
    name: 'Erillisopinnot',
    language: 'fi',
    credits: '10',
    minCredits: '1',
    maxCredits: '10',
    gradeScale: 'sis-0-5'
  })

  const responsibles = await asKopa('GET', `/api/courses/${CODE}/responsibles`)
  const [candidate] = responsibles.body
  assert.equal(candidate.userId, null)
  const { employeeId, uid, name, email } = candidate

  const created = await asKopa('POST', '/api/courses', {
    courseCode: CODE,
    ...sisu.body,
    graders: [],
    newGraders: [{ employeeId, uid, name, email }]
  })
  assert.equal(created.status, 200, JSON.stringify(created.body))
  const [course] = created.body
  assert.equal(course.isKopa, true)
  assert.deepEqual(
    course.graders.map((grader) => grader.employeeId),
    [EMPLOYEE.employeeNumber]
  )

  // The report form: an erilliskirjaus in the new grader's name, on the course's default credits
  const reported = await asKopa('POST', '/api/sis_raw_entries', {
    courseId: course.id,
    graderId: EMPLOYEE.employeeNumber,
    date: new Date(),
    data: [{ studentId: STUDENT.studentNumber, grade: '4', course: '', isExtra: true }]
  })
  assert.equal(reported.status, 200, JSON.stringify(reported.body))
  const extraEntry = await db.extra_entries.findOne({ include: ['rawEntry'] })
  const grader = await db.users.findOne({ where: { employeeId: EMPLOYEE.employeeNumber } })
  assert.equal(extraEntry.rawEntry.graderId, grader.id)
  assert.equal(extraEntry.rawEntry.reporterId, kopa.id)

  // Sending it
  const sent = await asKopa('POST', '/api/entries_to_sis', { extraEntryIds: [extraEntry.id] })
  assert.equal(sent.status, 200, JSON.stringify(sent.body))

  const sends = importer.requests.filter(({ url }) => url === '/suotar/send/course-unit-attainment')
  assert.equal(sends.length, 1)
  const [attainment] = sends[0].body
  assert.deepEqual(
    {
      courseUnitId: attainment.courseUnitId,
      gradeScaleId: attainment.gradeScaleId,
      gradeId: attainment.gradeId,
      credits: attainment.credits,
      personId: attainment.personId,
      acceptorPersons: attainment.acceptorPersons,
      attainmentLanguageUrn: attainment.attainmentLanguageUrn,
      state: attainment.state
    },
    {
      courseUnitId: 'cu-current',
      gradeScaleId: 'sis-0-5',
      gradeId: '4',
      credits: 10,
      personId: STUDENT.id,
      acceptorPersons: [{ roleUrn: 'urn:code:attainment-acceptor-type:approved-by', personId: EMPLOYEE.id }],
      attainmentLanguageUrn: 'urn:code:language:fi',
      state: 'ATTAINED'
    }
  )
  assert.ok(attainment.studyRightId, 'the attainment needs a study right')

  await extraEntry.reload()
  assert.equal(extraEntry.sendState, 'ACCEPTED')
  assert.ok(extraEntry.sent)
})

const createCourse = async (fields) => {
  const created = await asKopa('POST', '/api/courses', {
    courseCode: CODE,
    name: 'Erillisopinnot',
    language: 'fi',
    credits: '5',
    gradeScale: 'sis-0-5',
    graders: [],
    ...fields
  })
  assert.equal(created.status, 200, JSON.stringify(created.body))
  return created.body[0]
}

const reportAsFaculty = (course, acceptorFaculty) =>
  asKopa('POST', '/api/sis_raw_entries', {
    courseId: course.id,
    acceptorFaculty,
    date: new Date(),
    data: [{ studentId: STUDENT.studentNumber, grade: '4', course: '', isExtra: true }]
  })

test('a faculty chosen in place of the grader is the acceptor Sisu gets', async () => {
  const course = await createCourse({ acceptorFaculty: 'H50' })

  const reported = await reportAsFaculty(course, 'H50')
  assert.equal(reported.status, 200, JSON.stringify(reported.body))
  const extraEntry = await db.extra_entries.findOne()

  const sent = await asKopa('POST', '/api/entries_to_sis', { extraEntryIds: [extraEntry.id] })
  assert.equal(sent.status, 200, JSON.stringify(sent.body))

  const [send] = importer.requests.filter(({ url }) => url === '/suotar/send/course-unit-attainment')
  assert.deepEqual(send.body[0].acceptorPersons, [
    {
      roleUrn: 'urn:code:attainment-acceptor-type:approved-by',
      text: {
        fi: 'Matemaattis-luonnontieteellinen tiedekunta',
        sv: 'Matematisk-naturvetenskapliga fakulteten',
        en: 'Faculty of Science'
      }
    }
  ])

  await extraEntry.reload()
  assert.equal(extraEntry.sendState, 'ACCEPTED')
})

test('a faculty the course does not have cannot be chosen as its grader', async () => {
  const course = await createCourse({ acceptorFaculty: 'H50' })

  const reported = await reportAsFaculty(course, 'H40')

  assert.equal(reported.status, 403)
  assert.equal(await db.raw_entries.count(), 0)
})
