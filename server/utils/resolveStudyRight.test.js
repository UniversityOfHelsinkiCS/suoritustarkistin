const { test, describe } = require('node:test')
const assert = require('node:assert')

const { resolveStudyRight } = require('./resolveStudyRight')

const studyRight = (overrides = {}) => ({
  id: 'otm-sr-1',
  valid: { startDate: '2026-08-01', endDate: '2027-07-31' },
  grantDate: '2026-08-01T00:00:00.000Z',
  term_registrations: { termRegistrations: [] },
  ...overrides
})

const autumn2026 = (termRegistrationType) => ({
  term_registrations: {
    termRegistrations: [{ studyTerm: { studyYearStartYear: 2026, termIndex: 0 }, termRegistrationType }]
  }
})

describe('resolving the study right for an attainment', () => {
  test('takes an open university study right created in Sisu, which has no term registrations', () => {
    const open = studyRight({ organisation: { code: 'H930' } })
    assert.equal(resolveStudyRight([open], '2026-10-06').id, 'otm-sr-1')
  })

  test('takes a degree study right without a term registration for the attainment term', () => {
    const degree = studyRight({ organisation: { code: 'H60' } })
    assert.equal(resolveStudyRight([degree], '2026-10-06').id, 'otm-sr-1')
  })

  test('prefers the study right of the course unit faculty over one attending elsewhere', () => {
    const elsewhere = studyRight({ id: 'otm-elsewhere', organisation: { code: 'H50' }, ...autumn2026('ATTENDING') })
    const ofCourse = studyRight({ id: 'otm-of-course', organisation: { code: 'H60' } })
    const courseOrganisationCodes = ['H600', 'H60', 'HY']
    assert.equal(resolveStudyRight([elsewhere, ofCourse], '2026-10-06', courseOrganisationCodes).id, 'otm-of-course')
  })

  test('takes a study right registered as not attending for the term last, even of the course unit faculty', () => {
    const absent = studyRight({ id: 'otm-absent', organisation: { code: 'H60' }, ...autumn2026('NONATTENDING') })
    const other = studyRight({ id: 'otm-other', organisation: { code: 'H50' } })
    assert.equal(resolveStudyRight([absent, other], '2026-10-06', ['H60']).id, 'otm-other')
  })

  test('prefers a study right registered as attending for the term over one without a registration', () => {
    const unregistered = studyRight({ id: 'otm-unregistered', organisation: { code: 'H50' } })
    const attending = studyRight({ id: 'otm-attending', organisation: { code: 'H70' }, ...autumn2026('ATTENDING') })
    assert.equal(resolveStudyRight([unregistered, attending], '2026-10-06').id, 'otm-attending')
  })
})
