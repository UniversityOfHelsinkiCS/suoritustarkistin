const { test, describe } = require('node:test')
const assert = require('node:assert')

const { areValidNewRawEntries, doesNotMatchCourseCredits } = require('./validators')

const ROW = { studentId: '010000003', grade: '3', credits: '', language: '', course: '', duplicate: false }

const isValid = (row = {}, report = {}) =>
  areValidNewRawEntries({
    graderId: '7002',
    courseId: 1,
    date: new Date(2026, 4, 22),
    data: [{ ...ROW, ...row }],
    ...report
  })

describe('a report', () => {
  test('is valid with a grader, a course, a date and valid rows', () => {
    assert.equal(isValid(), true)
  })

  test('is valid with a faculty in place of the grader', () => {
    assert.equal(isValid({}, { graderId: undefined, acceptorFaculty: 'H50' }), true)
  })

  test('is valid when every row names its own course, credits, language and date', () => {
    const row = { course: 'TKT10002', credits: '5', language: 'en', attainmentDate: new Date(2026, 4, 22, 6) }

    assert.equal(isValid(row, { courseId: undefined, date: undefined }), true)
  })

  for (const [why, report] of [
    ['no grader', { graderId: '' }],
    ['no course for a row that names none', { courseId: undefined }],
    ['no date for a row that has none', { date: undefined }]
  ]) {
    test(`is invalid with ${why}`, () => {
      assert.equal(isValid({}, report), false)
    })
  }
})

describe('a row is invalid with', () => {
  for (const [why, row] of [
    ['a student number failing its checksum', { studentId: '010000002' }],
    ['no grade', { grade: undefined }],
    ['a grade on no Sisu scale', { grade: '7' }],
    ['credits not in half steps', { credits: '2,2' }],
    ['a language Sisu does not use', { language: 'se' }],
    ['a date of its own that is not one', { attainmentDate: 'yesterday' }],
    ['the same student twice on the course', { duplicate: true }]
  ]) {
    test(why, () => {
      assert.equal(isValid(row), false)
    })
  }
})

describe('credits do not match the course', () => {
  const course = { credits: '5,0' }
  const kopa = { ...course, isKopa: true, minCredits: '1', maxCredits: '10' }

  test('when they are another amount', () => {
    assert.equal(doesNotMatchCourseCredits(course, '4'), true)
  })

  test('not when the same amount is written otherwise', () => {
    assert.equal(doesNotMatchCourseCredits(course, '5'), false)
  })

  test('on a KOPA course, only when outside its range', () => {
    assert.equal(doesNotMatchCourseCredits(kopa, '4'), false)
    assert.equal(doesNotMatchCourseCredits(kopa, '12'), true)
  })
})
