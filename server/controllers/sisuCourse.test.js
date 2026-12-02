/**
 * Filling a new course from Sisu by its code: the course unit version valid now, mapped to
 * the values Suotar can store. Anything it cannot store is left for the user.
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
const { currentVersion, toCourseFields } = require('@server/utils/sisuCourse')

const headersFor = ({ employeeId, uid }) => ({ employeenumber: employeeId, uid, givenname: uid, sn: uid })

const courseUnit = (overrides = {}) => ({
  code: 'TKT90001',
  name: { fi: 'Tietokantojen perusteet', en: 'Databases', sv: 'Databaser' },
  credits: { min: 5, max: 5 },
  gradeScaleId: 'sis-0-5',
  possibleAttainmentLanguages: ['urn:code:language:en', 'urn:code:language:fi'],
  validityPeriod: { startDate: '2020-08-01' },
  ...overrides
})

describe('the fields of a course unit', () => {
  test('are its Finnish name, Finnish if offered, its credits and grade scale', () => {
    assert.deepEqual(toCourseFields(courseUnit()), {
      name: 'Tietokantojen perusteet',
      language: 'fi',
      credits: '5',
      minCredits: null,
      maxCredits: null,
      gradeScale: 'sis-0-5'
    })
  })

  test('fall back to another name and the first language Suotar knows', () => {
    const fields = toCourseFields(
      courseUnit({
        name: { en: 'Databases' },
        possibleAttainmentLanguages: ['urn:code:language:de', 'urn:code:language:sv']
      })
    )
    assert.equal(fields.name, 'Databases')
    assert.equal(fields.language, 'sv')
  })

  test('give a credit range, with its maximum as the default credits', () => {
    const fields = toCourseFields(courseUnit({ credits: { min: 1, max: 7.5 } }))
    assert.equal(fields.credits, '7,5')
    assert.equal(fields.minCredits, '1')
    assert.equal(fields.maxCredits, '7,5')
  })

  test('leave out what Suotar cannot store', () => {
    const fields = toCourseFields(
      courseUnit({ credits: { min: 1.25, max: 1.25 }, gradeScaleId: 'hy-arvast-102', possibleAttainmentLanguages: [] })
    )
    assert.equal(fields.credits, null)
    assert.equal(fields.gradeScale, null)
    assert.equal(fields.language, null)
  })
})

describe('the version of a course code', () => {
  const now = new Date('2025-01-01').getTime()
  const old = courseUnit({ id: 'old', validityPeriod: { startDate: '2017-08-01', endDate: '2020-08-01' } })
  const valid = courseUnit({ id: 'valid', validityPeriod: { startDate: '2020-08-01' } })
  const future = courseUnit({ id: 'future', validityPeriod: { startDate: '2026-08-01' } })

  test('is the one valid now', () => {
    assert.equal(currentVersion([old, future, valid], now).id, 'valid')
  })

  test('is the newest when none is valid now', () => {
    assert.equal(currentVersion([old, future], now).id, 'future')
  })

  test('is missing when Sisu has none', () => {
    assert.equal(currentVersion([], now), null)
  })
})

describe('fetching a course from Sisu', () => {
  let admin
  let kopa
  let grader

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
  })

  const fetchAs = (user, courseCode) => request('GET', `/api/courses/${courseCode}/sisu`, { headers: headersFor(user) })

  test('gives an admin and a KOPA user the fields of the course unit', async () => {
    importer.respondByPath({ '/suotar/course-units': { TKT90001: [courseUnit()] } })

    for (const user of [admin, kopa]) {
      const { status, body } = await fetchAs(user, 'TKT90001')
      assert.equal(status, 200)
      assert.equal(body.name, 'Tietokantojen perusteet')
    }
    assert.equal(importer.requests[0].url, '/suotar/course-units')
    assert.deepEqual(importer.requests[0].body, ['TKT90001'])
  })

  test('is a 404 for a code Sisu does not know', async () => {
    importer.respondByPath({ '/suotar/course-units': {} })

    const { status, body } = await fetchAs(admin, 'TKT90009')

    assert.equal(status, 404)
    assert.match(body.error, /TKT90009 was not found in Sisu/)
  })

  test('is refused to a grader', async () => {
    assert.equal((await fetchAs(grader, 'TKT90001')).status, 401)
  })
})
