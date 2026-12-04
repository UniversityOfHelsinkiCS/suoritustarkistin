const moment = require('moment')
const { flatten, minBy } = require('lodash')

const OPEN_UNIVERSITY_CODE = 'H930'
const TERM_STARTDATE = '08-01'

const resolveTerm = (attainmentDate) => {
  const date = new Date(attainmentDate)
  const year = date.getFullYear()
  const attainmentTermIndex = moment(date).isBefore(moment(`${year}-${TERM_STARTDATE}`)) ? 1 : 0

  return {
    attainmentStartYear: attainmentTermIndex === 1 ? year - 1 : year,
    attainmentTermIndex
  }
}

// Sisu has no field for this; the organisation that granted the study right tells. Not the id:
// open university study rights created in Sisu itself get the same otm- ids as degree ones.
const isOpenUniversity = (studyRight) => studyRight?.organisation?.code === OPEN_UNIVERSITY_CODE

/**
 * The study right valid on the attainment date and granted by then; {} if there is none.
 * courseOrganisationCodes are the course unit's organisations and those above them.
 */
const resolveStudyRight = (studyRights, attainmentDate, courseOrganisationCodes = []) => {
  const attDate = moment(attainmentDate)
  const { attainmentStartYear, attainmentTermIndex } = resolveTerm(attDate)

  const isValidOnAttainmentDate = ({ valid, grantDate }) =>
    moment(valid.startDate).isSameOrBefore(attDate) &&
    moment(valid.endDate).isAfter(attDate) &&
    moment(grantDate).isSameOrBefore(attDate)

  const registrationTypes = (studyRight) =>
    (studyRight.term_registrations?.termRegistrations || [])
      .filter(
        (registration) =>
          registration?.studyTerm?.studyYearStartYear === attainmentStartYear &&
          registration.studyTerm.termIndex === attainmentTermIndex
      )
      .map(({ termRegistrationType }) => termRegistrationType)

  // Study right selection is prioritised by a weighted score, lowest score wins:
  // 1. Not registered as non-attending
  // 2. Faculty matches course
  // 3. Registered as attending
  const rank = (studyRight) => {
    const types = registrationTypes(studyRight)
    const registeredAttending = types.some((type) => type === 'ATTENDING')
    const notAttending = types.length > 0 && !registeredAttending
    const ofCourseFaculty = courseOrganisationCodes.includes(studyRight.organisation?.code)
    const attending = registeredAttending || isOpenUniversity(studyRight)
    return (notAttending ? 4 : 0) + (ofCourseFaculty ? 0 : 2) + (attending ? 0 : 1)
  }

  return minBy(studyRights.filter(isValidOnAttainmentDate), rank) || {}
}

/**
 * Figure out closest study right for given date. If the date is not within any study right
 * correct also the date to be valid.
 *
 * Returns array with [id, correctedAttainmentDate]
 */
const getClosestStudyRight = (studyRights, attainmentDate) => {
  const attDate = moment(attainmentDate)

  const dates =
    flatten(
      studyRights.map(({ valid, id }) => [
        { date: moment(valid.startDate), id },
        { date: moment(valid.endDate), id }
      ])
    ).sort((a, b) => Math.abs(attDate.diff(a.date)) - Math.abs(attDate.diff(b.date)))[0] || {}
  const { id } = dates

  if (!id) return []

  const studyRight = studyRights.find((s) => s.id === id)
  const { valid } = studyRight
  const grantDate = moment(studyRight.grantDate)

  const studyRightStart = moment(valid.startDate)
  const studyRightEnd = moment(valid.endDate)
  if (attDate.isBetween(studyRightStart, studyRightEnd)) return [id, attDate]

  let newAttainmentDate
  if (attDate.isBefore(studyRightStart)) newAttainmentDate = studyRightStart
  else if (attDate.isSameOrAfter(studyRightEnd)) newAttainmentDate = studyRightEnd.subtract(1, 'day')

  if (grantDate.isBetween(studyRightStart, studyRightEnd) && newAttainmentDate.isBefore(grantDate))
    newAttainmentDate = grantDate

  return [id, newAttainmentDate]
}

module.exports = { resolveStudyRight, getClosestStudyRight, resolveTerm, isOpenUniversity }
