const { test, before, after, beforeEach, describe, mock } = require('node:test')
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
const logger = require('@server/utils/logger')
const fixtures = require('../../e2e-importer/data.json')
const { peopleOf, toGraderCandidates } = require('@server/utils/graderCandidates')

const STUDENT = fixtures.students.find(({ studentNumber }) => studentNumber === '015448314')
const EMPLOYEE = fixtures.employees.find(({ employeeNumber }) => employeeNumber === '9111111')

const ROLE = 'urn:code:course-unit-realisation-responsibility-info-type:'

const person = (id, employeeNumber, uid, firstNames, lastName) => ({
  id,
  employeeNumber,
  eduPersonPrincipalName: uid ? `${uid}@helsinki.fi` : null,
  firstNames,
  lastName,
  primaryEmail: uid ? `${uid}@helsinki.fi` : null
})

const RESPONSIBLES = {
  'hy-hlo-grader': { person: person('hy-hlo-grader', '7002', 'grader', 'Gunnar', 'Grader'), roles: [`${ROLE}teacher`] },
  'hy-hlo-teacher': {
    person: person('hy-hlo-teacher', '9111111', 'teacher', 'Tiina', 'Teacher'),
    roles: [`${ROLE}responsible-teacher`, `${ROLE}teacher`]
  },
  'hy-hlo-admin': {
    person: person('hy-hlo-admin', '7010', 'office', 'Olli', 'Office'),
    roles: [`${ROLE}administrative-person`]
  },
  'hy-hlo-external': {
    person: person('hy-hlo-external', null, null, 'Erkki', 'External'),
    roles: [`${ROLE}teacher`]
  },
  'hy-hlo-missing': { person: undefined, roles: [`${ROLE}teacher`] }
}

const headersFor = ({ employeeId, uid }) => ({ employeenumber: employeeId, uid, givenname: uid, sn: uid })

const course = (courseCode, extra = {}) => ({
  name: courseCode,
  courseCode,
  language: 'fi',
  credits: '5,0',
  gradeScale: 'sis-0-5',
  ...extra
})

const newGrader = (key) => {
  const { person: p } = RESPONSIBLES[key]
  return {
    employeeId: p.employeeNumber,
    uid: p.eduPersonPrincipalName.split('@')[0],
    name: `${p.firstNames} ${p.lastName}`,
    email: p.primaryEmail
  }
}

let admin
let grader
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
  importer.reset()
  admin = await db.users.create({ name: 'admin', uid: 'admin', employeeId: '7001', isAdmin: true })
  grader = await db.users.create({ name: 'grader', uid: 'grader', employeeId: '7002', isGrader: true })
  kopa = await db.users.create({ name: 'kopa', uid: 'kopa', employeeId: '7003', isKopa: true })
})

const asAdmin = (method, path, body) => request(method, path, { headers: headersFor(admin), body })

describe('candidates from the responsible persons of a course', () => {
  test('are matched against Suotar users', async () => {
    const office = await db.users.create({ name: 'office', uid: 'office', employeeId: '7010', isKopa: true })
    importer.respondByPath({ '/suotar/responsibles/TKT90001': RESPONSIBLES })

    const { status, body } = await asAdmin('GET', '/api/courses/TKT90001/responsibles')

    assert.equal(status, 200)
    const byPerson = Object.fromEntries(body.map((candidate) => [candidate.personId, candidate]))
    assert.equal(byPerson['hy-hlo-grader'].userId, grader.id)
    assert.deepEqual(byPerson['hy-hlo-grader'].suotarRoles, ['Grader'])
    assert.equal(byPerson['hy-hlo-admin'].userId, office.id)
    assert.deepEqual(byPerson['hy-hlo-admin'].suotarRoles, ['KOPA'])
    assert.deepEqual(byPerson['hy-hlo-admin'].roles, ['administrative-person'])
    assert.equal(byPerson['hy-hlo-teacher'].userId, null)
    assert.deepEqual(byPerson['hy-hlo-teacher'].suotarRoles, [])
    assert.deepEqual(byPerson['hy-hlo-teacher'].roles, ['responsible-teacher', 'teacher'])
    assert.equal(byPerson['hy-hlo-external'].employeeId, null)
    assert.equal(byPerson['hy-hlo-missing'], undefined)
  })

  test('are refused to a non-admin', async () => {
    const { status } = await request('GET', '/api/courses/TKT90001/responsibles', { headers: headersFor(grader) })
    assert.equal(status, 401)
  })

  test('match a user by uid when the employee number differs', () => {
    const [candidate] = toGraderCandidates(peopleOf({ a: RESPONSIBLES['hy-hlo-teacher'] }), [
      { id: 5, uid: 'teacher', employeeId: null, isGrader: true }
    ])
    assert.equal(candidate.userId, 5)
    assert.deepEqual(candidate.suotarRoles, ['Grader'])
  })

  test('come by their most involved role, then by name', () => {
    const responsibles = {
      a: { person: person('a', '1', 'a', 'Aino', 'A'), roles: [`${ROLE}teacher`] },
      b: { person: person('b', '2', 'b', 'Bertta', 'B'), roles: [`${ROLE}teacher`] },
      c: { person: person('c', '3', 'c', 'Cecilia', 'C'), roles: [`${ROLE}teacher`] },
      d: { person: person('d', '4', 'd', 'Aada', 'D'), roles: [`${ROLE}teacher`] },
      e: { person: person('e', '5', 'e', 'Eero', 'E'), roles: [`${ROLE}contact-info`] },
      f: { person: person('f', '6', 'f', 'Frans', 'F'), roles: [`${ROLE}administrative-person`] },
      g: { person: person('g', '7', 'g', 'Greta', 'G'), roles: [`${ROLE}teacher`, `${ROLE}responsible-teacher`] }
    }
    const candidates = toGraderCandidates(peopleOf(responsibles), [])
    assert.deepEqual(
      candidates.map(({ personId }) => personId),
      ['g', 'd', 'a', 'b', 'c', 'f', 'e']
    )
    assert.deepEqual(candidates[0].roles, ['responsible-teacher', 'teacher'])
  })
})

describe('a new grader saved with a course', () => {
  test('is created without roles and linked to the course', async () => {
    const { status, body } = await asAdmin('POST', '/api/courses', {
      ...course('TKT90001', { isKopa: true }),
      graders: [grader.id],
      newGraders: [newGrader('hy-hlo-teacher')]
    })

    assert.equal(status, 200)
    assert.deepEqual(body[0].graders.map(({ uid }) => uid).sort(), ['grader', 'teacher'])
    const teacher = await db.users.findOne({ where: { employeeId: '9111111' } })
    assert.equal(teacher.name, 'Tiina Teacher')
    assert.equal(teacher.email, 'teacher@helsinki.fi')
    assert.equal(teacher.isGrader, false)
    assert.equal(teacher.isAdmin, false)
    assert.equal(teacher.isKopa, false)
  })

  test('reuses the user who has the employee number or the uid', async () => {
    const byEmployeeId = await db.users.create({ name: 'old', uid: 'someone', employeeId: '9111111' })
    const byUid = await db.users.create({ name: 'old office', uid: 'office', employeeId: null, isKopa: true })

    const { status } = await asAdmin('POST', '/api/courses', {
      ...course('TKT90001'),
      graders: [],
      newGraders: [newGrader('hy-hlo-teacher'), newGrader('hy-hlo-admin')]
    })

    assert.equal(status, 200)
    assert.equal(await db.users.count(), 5)
    const linked = await db.users_courses.findAll()
    assert.deepEqual(linked.map(({ userId }) => userId).sort(), [byEmployeeId.id, byUid.id].sort())
    await byUid.reload()
    assert.equal(byUid.isKopa, true)
    assert.equal(byUid.employeeId, null)
  })

  test('is the user with the employee number when another user has the uid', async () => {
    const byEmployeeId = await db.users.create({ name: 'right', uid: 'someone', employeeId: '9111111' })
    await db.users.create({ name: 'wrong', uid: 'teacher', employeeId: '9999999' })

    await asAdmin('POST', '/api/courses', {
      ...course('TKT90001'),
      graders: [],
      newGraders: [newGrader('hy-hlo-teacher')]
    })

    const linked = await db.users_courses.findAll()
    assert.deepEqual(
      linked.map(({ userId }) => userId),
      [byEmployeeId.id]
    )
  })

  test('is not created twice when the course is saved again', async () => {
    const { body } = await asAdmin('POST', '/api/courses', {
      ...course('TKT90001'),
      graders: [],
      newGraders: [newGrader('hy-hlo-teacher')]
    })
    const { id } = body[0]

    const { status } = await asAdmin('PUT', `/api/courses/${id}`, {
      ...course('TKT90001'),
      graders: [],
      newGraders: [newGrader('hy-hlo-teacher')]
    })

    assert.equal(status, 200)
    assert.equal(await db.users.count({ where: { employeeId: '9111111' } }), 1)
    assert.equal(await db.users_courses.count(), 1)
  })

  test('can be added while another grader is removed', async () => {
    const created = await db.courses.create(course('TKT90001'))
    await grader.addCourse(created)

    const { status, body } = await asAdmin('PUT', `/api/courses/${created.id}`, {
      ...course('TKT90001'),
      graders: [],
      newGraders: [newGrader('hy-hlo-teacher')]
    })

    assert.equal(status, 200)
    assert.deepEqual(
      body[0].graders.map(({ uid }) => uid),
      ['teacher']
    )
  })

  for (const [why, newGraders] of [
    ['no employee number', [{ ...newGrader('hy-hlo-teacher'), employeeId: null }]],
    ['no uid', [{ ...newGrader('hy-hlo-teacher'), uid: null }]],
    ['no name', [{ ...newGrader('hy-hlo-teacher'), name: '' }]],
    ['an employee number that is not a string', [{ ...newGrader('hy-hlo-teacher'), employeeId: 9111111 }]],
    ['a uid that is not a string', [{ ...newGrader('hy-hlo-teacher'), uid: { $ne: null } }]],
    ['not a list', newGrader('hy-hlo-teacher')]
  ]) {
    test(`is refused with ${why}`, async () => {
      const { status } = await asAdmin('POST', '/api/courses', { ...course('TKT90001'), graders: [], newGraders })
      assert.equal(status, 400)
      assert.equal(await db.courses.count(), 0)
    })
  }
})

describe('a grader without roles', () => {
  let teacher
  let kopaCourse

  beforeEach(async () => {
    const { body } = await asAdmin('POST', '/api/courses', {
      ...course('TKT90001', { isKopa: true }),
      graders: [],
      newGraders: [newGrader('hy-hlo-teacher')]
    })
    kopaCourse = body[0]
    teacher = await db.users.findOne({ where: { employeeId: '9111111' } })
  })

  test('has no access to Suotar', async () => {
    const { status } = await request('GET', '/api/sis_reports', { headers: headersFor(teacher) })
    assert.equal(status, 401)
  })

  test('is announced to admins on their first login, once', async () => {
    const info = mock.method(logger, 'info')
    try {
      const login = () => request('GET', '/api/sis_reports', { headers: headersFor(teacher) })
      await Promise.all([login(), login(), login()])
      await login()
      await request('GET', '/api/sis_reports', { headers: headersFor(grader) })

      const announced = info.mock.calls.filter(({ arguments: [message] }) => String(message).startsWith('New user'))
      assert.equal(announced.length, 1)
    } finally {
      info.mock.restore()
    }
  })

  test('is offered to a KOPA user as a grader of the course', async () => {
    const { body } = await request('GET', `/api/users/${kopa.id}/graders`, { headers: headersFor(kopa) })
    assert.deepEqual(
      body.map(({ uid }) => uid),
      ['teacher']
    )
  })

  test('can be named by a KOPA user as the acceptor of an erilliskirjaus', async () => {
    importer.respondByPath({
      '/students': [STUDENT],
      '/employees': [EMPLOYEE],
      '/suotar/attainments': [],
      // The report has no plain entries, but processing them still asks
      '/suotar/enrolments': [],
      '/suotar/study-rights': [],
      '/suotar/study-rights-by-person': fixtures.studyRightsByPeron.filter(({ personId }) => personId === STUDENT.id),
      '/suotar/course-unit-ids': {
        TKT90001: [{ id: 'cu-TKT90001', code: 'TKT90001', validityPeriod: { startDate: '2020-08-01' } }]
      },
      '/grades': fixtures.grades
    })

    const { status, body } = await request('POST', '/api/sis_raw_entries', {
      headers: headersFor(kopa),
      body: {
        courseId: kopaCourse.id,
        graderId: teacher.employeeId,
        date: new Date(),
        data: [{ studentId: STUDENT.studentNumber, grade: '4', course: '', isExtra: true }]
      }
    })

    assert.equal(status, 200, JSON.stringify(body))
    const extraEntry = await db.extra_entries.findOne({ include: ['rawEntry'] })
    assert.equal(extraEntry.verifierPersonId, EMPLOYEE.id)
    assert.equal(extraEntry.rawEntry.graderId, teacher.id)
    assert.equal(extraEntry.rawEntry.reporterId, kopa.id)
  })
})
