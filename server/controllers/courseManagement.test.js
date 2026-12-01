/**
 * Managing courses: admins manage every course, KOPA users only KOPA courses, adding graders
 * only from the responsible persons of the course in Sisu. Once completions are reported on a
 * course its code is locked and it cannot be deleted, for everyone.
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

const headersFor = ({ employeeId, uid }) => ({ employeenumber: employeeId, uid, givenname: uid, sn: uid })

const course = (courseCode, extra = {}) => ({
  name: courseCode,
  courseCode,
  language: 'fi',
  credits: '5,0',
  gradeScale: 'sis-0-5',
  ...extra
})

let admin
let kopa
let grader
let outsider
let kopaCourse
let plainCourse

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
  kopa = await db.users.create({ name: 'kopa', uid: 'kopa', employeeId: '7002', isKopa: true })
  grader = await db.users.create({ name: 'grader', uid: 'grader', employeeId: '7003', isGrader: true })
  outsider = await db.users.create({ name: 'outsider', uid: 'outsider', employeeId: '7004', isGrader: true })
  kopaCourse = await db.courses.create(course('TKT90001', { isKopa: true, isNewMooc: true }))
  plainCourse = await db.courses.create(course('TKT90002'))
})

const as = (user, method, path, body) => request(method, path, { headers: headersFor(user), body })

const edit = (user, target, changes) =>
  as(user, 'PUT', `/api/courses/${target.id}`, { ...target.get({ plain: true }), graders: [], ...changes })

const reportOn = (target) =>
  db.raw_entries.create({
    studentNumber: '011000002',
    batchId: `${target.courseCode}-batch`,
    grade: '3',
    credits: '5',
    attainmentDate: new Date(),
    courseId: target.id,
    graderId: grader.id,
    reporterId: grader.id
  })

const asResponsible = ({ employeeId, uid }) => ({
  [`hy-hlo-${uid}`]: {
    person: {
      employeeNumber: employeeId,
      eduPersonPrincipalName: `${uid}@helsinki.fi`,
      firstNames: uid,
      lastName: uid,
      primaryEmail: `${uid}@helsinki.fi`
    },
    roles: ['urn:code:course-unit-realisation-responsibility-info-type:teacher']
  }
})

const responsiblesOf = (courseCode, ...people) =>
  importer.respondByPath({ [`/suotar/responsibles/${courseCode}`]: Object.assign({}, ...people.map(asResponsible)) })

const graderUids = (body) => body[0].graders.map(({ uid }) => uid).sort()

const courseCodes = (body) => body.map(({ courseCode }) => courseCode).sort()

describe('a KOPA user', () => {
  test('lists only KOPA courses', async () => {
    const { status, body } = await as(kopa, 'GET', '/api/courses')

    assert.equal(status, 200)
    assert.deepEqual(courseCodes(body), ['TKT90001'])
  })

  test('is not given the full grader list', async () => {
    assert.equal((await as(kopa, 'GET', '/api/users/graders')).status, 401)
  })

  test('creates KOPA courses only, without the erilliskirjaus and mooc.fi switches', async () => {
    responsiblesOf('TKT90003', grader)
    const { status, body } = await as(kopa, 'POST', '/api/courses', {
      ...course('TKT90003', { isKopa: false, useAsExtra: true, isNewMooc: true }),
      graders: [grader.id]
    })

    assert.equal(status, 200)
    assert.equal(body[0].isKopa, true)
    assert.notEqual(body[0].useAsExtra, true)
    assert.notEqual(body[0].isNewMooc, true)
    assert.deepEqual(graderUids(body), ['grader'])
  })

  test('edits a KOPA course but cannot make it non-KOPA or touch the erilliskirjaus and mooc.fi switches', async () => {
    const { status, body } = await edit(kopa, kopaCourse, {
      name: 'Renamed',
      isKopa: false,
      useAsExtra: true,
      isNewMooc: false
    })

    assert.equal(status, 200)
    assert.equal(body[0].name, 'Renamed')
    assert.equal(body[0].isKopa, true)
    assert.notEqual(body[0].useAsExtra, true)
    assert.equal(body[0].isNewMooc, true)
  })

  test('may delete a KOPA course', async () => {
    assert.equal((await as(kopa, 'DELETE', `/api/courses/${kopaCourse.id}`)).status, 200)
    assert.equal(await db.courses.count({ where: { id: kopaCourse.id } }), 0)
  })

  test('may not edit or delete a course that is not KOPA', async () => {
    assert.equal((await edit(kopa, plainCourse, { name: 'Renamed' })).status, 401)
    assert.equal((await as(kopa, 'DELETE', `/api/courses/${plainCourse.id}`)).status, 401)
    assert.equal((await db.courses.findByPk(plainCourse.id)).name, 'TKT90002')
  })
})

describe('graders a KOPA user adds', () => {
  const create = (graders, newGraders) =>
    as(kopa, 'POST', '/api/courses', { ...course('TKT90003'), graders, newGraders })

  test('must be responsible persons of the course in Sisu', async () => {
    responsiblesOf('TKT90003', grader)

    const { status, body } = await create([grader.id, outsider.id])

    assert.equal(status, 403)
    assert.match(body.error, /responsible persons of the course/)
    assert.equal(await db.courses.count({ where: { courseCode: 'TKT90003' } }), 0)
  })

  test('without Suotar access are created only when responsible', async () => {
    const stranger = { employeeId: '7099', uid: 'stranger', name: 'Stranger', email: 'stranger@helsinki.fi' }
    responsiblesOf('TKT90003', grader)

    assert.equal((await create([], [stranger])).status, 403)
    assert.equal(await db.users.count({ where: { uid: 'stranger' } }), 0)

    responsiblesOf('TKT90003', stranger)
    assert.equal((await create([], [stranger])).status, 200)
  })

  test('without Suotar access are taken from their Sisu record, not the request', async () => {
    responsiblesOf('TKT90003', { employeeId: '7099', uid: 'stranger' })

    const { status } = await create([], [{ employeeId: '7099', uid: 'someone', name: 'Someone', email: 'x@y.z' }])

    assert.equal(status, 200)
    const created = await db.users.findOne({ where: { employeeId: '7099' } })
    assert.equal(created.uid, 'stranger')
    assert.equal(created.name, 'stranger stranger')
    assert.equal(created.email, 'stranger@helsinki.fi')
  })

  test("cannot pair someone else's employee number with a responsible's username", async () => {
    responsiblesOf('TKT90003', grader)

    const { status } = await create([], [{ employeeId: outsider.employeeId, uid: 'grader', name: 'grader' }])

    assert.equal(status, 403)
    assert.equal(await db.courses.count({ where: { courseCode: 'TKT90003' } }), 0)
  })

  test('may be kept on a course without being responsible', async () => {
    await outsider.addCourse(kopaCourse)

    const { status, body } = await edit(kopa, kopaCourse, { graders: [outsider.id] })

    assert.equal(status, 200)
    assert.deepEqual(graderUids(body), ['outsider'])
  })

  test('next to kept ones must be responsible', async () => {
    await outsider.addCourse(kopaCourse)
    responsiblesOf('TKT90001', grader)

    assert.equal((await edit(kopa, kopaCourse, { graders: [outsider.id, admin.id] })).status, 403)
    const { status, body } = await edit(kopa, kopaCourse, { graders: [outsider.id, grader.id] })
    assert.equal(status, 200)
    assert.deepEqual(graderUids(body), ['grader', 'outsider'])
  })

  test('must all be responsible for a new course code', async () => {
    await outsider.addCourse(kopaCourse)
    responsiblesOf('TKT90005', grader)

    const { status } = await edit(kopa, kopaCourse, { courseCode: 'TKT90005', graders: [outsider.id] })

    assert.equal(status, 403)
    assert.equal((await db.courses.findByPk(kopaCourse.id)).courseCode, 'TKT90001')
  })

  test('are not limited for an admin, who needs no Sisu lookup', async () => {
    const { status, body } = await as(admin, 'POST', '/api/courses', {
      ...course('TKT90003'),
      graders: [outsider.id]
    })

    assert.equal(status, 200)
    assert.deepEqual(graderUids(body), ['outsider'])
    assert.equal(importer.requests.length, 0)
  })
})

test('a grader without the KOPA role may not manage courses', async () => {
  assert.equal((await as(grader, 'GET', '/api/courses')).status, 401)
  assert.equal((await as(grader, 'POST', '/api/courses', { ...course('TKT90003'), graders: [] })).status, 401)
  assert.equal((await edit(grader, kopaCourse, { name: 'Renamed' })).status, 401)
  assert.equal((await as(grader, 'DELETE', `/api/courses/${kopaCourse.id}`)).status, 401)
})

test('an admin may make a course KOPA and set the mooc.fi switch', async () => {
  const { body } = await edit(admin, plainCourse, { isKopa: true, isNewMooc: true })

  assert.equal(body[0].isKopa, true)
  assert.equal(body[0].isNewMooc, true)
})

describe('a course with reported completions', () => {
  beforeEach(async () => {
    await reportOn(kopaCourse)
  })

  test('is listed as locked, and the others are not', async () => {
    const { body } = await as(admin, 'GET', '/api/courses')
    const locked = Object.fromEntries(body.map(({ courseCode, hasEntries }) => [courseCode, hasEntries]))

    assert.deepEqual(locked, { TKT90001: true, TKT90002: false })
  })

  const isLockedFor = (role, user) => {
    test(`keeps its code when ${role} edits it, while the rest still changes`, async () => {
      const { status, body } = await edit(user(), kopaCourse, { courseCode: 'TKT90009' })
      assert.equal(status, 400)
      assert.match(body.error, /course code cannot be changed/)

      const renamed = await edit(user(), kopaCourse, { name: 'Renamed' })
      assert.equal(renamed.status, 200)
      assert.equal(renamed.body[0].name, 'Renamed')
    })

    test(`cannot be deleted by ${role}`, async () => {
      const { status, body } = await as(user(), 'DELETE', `/api/courses/${kopaCourse.id}`)

      assert.equal(status, 400)
      assert.match(body.error, /cannot be deleted/)
      assert.equal(await db.courses.count({ where: { id: kopaCourse.id } }), 1)
    })
  }

  isLockedFor('an admin', () => admin)
  isLockedFor('a KOPA user', () => kopa)

  test('a course without completions can still change its code', async () => {
    const { status, body } = await edit(admin, plainCourse, { courseCode: 'TKT90009' })

    assert.equal(status, 200)
    assert.equal(body[0].courseCode, 'TKT90009')
  })
})
