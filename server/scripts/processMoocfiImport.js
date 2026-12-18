/**
 * Spec section 3, everything up to the Sisu send: resolve each item, and write the
 * raw_entries and entries rows a send will use.
 *
 * Not `processEntries`: that picks the enrolment itself by matching the attainment date
 * against realisation activity periods, where the spec has the caller name the enrolment it
 * chose in section 2. What Sisu accepts of an attainment is shared through
 * sisuAttainmentRules.js.
 */

const _ = require('lodash')
const moment = require('moment')
const { Op } = require('sequelize')
const { v4: uuidv4 } = require('uuid')

const db = require('../models/index')
const {
  asSisuDay,
  getDateWithinStudyright,
  validateCredits,
  creditRangeFor,
  mapGrades,
  generateEntryId,
  ACCEPTED_ENROLMENT_STATE,
  ASSESSMENT_ITEM_ATTAINMENT_TYPE
} = require('../utils/sisuAttainmentRules')
const { moocfiLogger } = require('../utils/moocfiLogger')
const { courseNotAllowedReason } = require('../utils/moocfiCourses')
const { CODES, okItem, errorItem, serviceUnavailable } = require('../utils/moocfiResults')
const { identicalCompletionFound, isImprovedGrade } = require('../utils/earlierCompletions')
const {
  getStudents,
  getGrades,
  getEnrolments,
  getAcceptorPersons,
  getMultipleStudyRights,
  getEarlierAttainmentsWithoutSubstituteCourses
} = require('../services/importer')

// The two ways resolveItem answers an item outright. The third is returning rows to send.
const answer = (requestItemId, code, result) => ({ result: okItem(requestItemId, code, result) })
const reject = (requestItemId, code, message) => ({ result: errorItem(requestItemId, code, { message }) })

const key = (left, right) => `${left} ${right}`

// Z is the offset, so a timestamp without one does not parse. The bare date is for backwards
// compatibility.
const ATTAINMENT_DATE_FORMATS = ['YYYY-MM-DDTHH:mm:ssZ', 'YYYY-MM-DDTHH:mm:ss.SSSZ', 'YYYY-MM-DD']

const parseAttainmentDate = (value) => moment(value, ATTAINMENT_DATE_FORMATS, true)

// The intra-batch duplicate check's key
const completionKey = ({ studentNumber, courseCode, gradeScaleId, gradeId, credits, attainmentDate }) =>
  [studentNumber, courseCode, gradeScaleId, gradeId, credits, attainmentDate].join('|')

// An existing attainment as duplicateAttainment and notImprovedAttainment report it.
const toAttainment = (attainment) => ({
  id: attainment.id,
  type: attainment.type,
  state: attainment.state,
  attainmentDate: attainment.attainmentDate,
  registrationDate: attainment.registrationDate,
  gradeScaleId: attainment.gradeScaleId,
  gradeId: attainment.gradeId
})

/**
 * The Sisu copy lags, so a completion Suotar itself got accepted recently may not show up in
 * the earlier attainments yet. Not matched on the date: a cron run dates the same completion
 * differently.
 */
const fetchRecentlyAccepted = (items, coursesByCode) =>
  db.entries.findAll({
    where: {
      sendState: 'ACCEPTED',
      sent: { [Op.gte]: moment().subtract(24, 'hours').toDate() }
    },
    include: [
      {
        association: 'rawEntry',
        required: true,
        where: {
          studentNumber: [...new Set(items.map(({ studentNumber }) => studentNumber))],
          courseId: [...coursesByCode.values()].map(({ id }) => id)
        }
      }
    ]
  })

/**
 * mooc.fi sends (gradeScaleId, gradeId); the rules downstream are written against the Finnish
 * grade string. The scale is the enrolment's, which resolveItem has already checked the caller
 * agrees with, so what is left to fail here is a grade id the scale does not have.
 */
const gradeOnScale = (gradeScales, gradeScaleId, gradeId) => {
  const abbreviation = gradeScales[gradeScaleId]?.find(({ localId }) => String(localId) === String(gradeId))
    ?.abbreviation?.fi
  if (!abbreviation) return undefined
  const grade = mapGrades(gradeScales, gradeScaleId, { grade: abbreviation })
  return grade && { abbreviation, localId: grade.localId }
}

/**
 * One batch of lookups for the whole request, exposed as per-item lookups so the keying stays
 * here. `earlierAttainments` is passed out whole because the shared checks take a batch.
 */
const fetchContext = async (items) => {
  const courses = await db.courses.findAll({
    where: { courseCode: [...new Set(items.map(({ courseCode }) => courseCode))] }
  })
  const coursesByCode = new Map(courses.map((course) => [course.courseCode, course]))

  const persons = await getStudents([...new Set(items.map(({ studentNumber }) => studentNumber))])
  const personsByStudentNumber = new Map((persons || []).map((person) => [person.studentNumber, person]))

  const resolvable = [
    ...new Map(
      items
        .filter(
          ({ studentNumber, courseCode }) => personsByStudentNumber.has(studentNumber) && coursesByCode.has(courseCode)
        )
        .map((item) => [key(item.studentNumber, item.courseCode), item])
    ).values()
  ]

  const groups = resolvable.length
    ? await getEnrolments(
        resolvable.map(({ studentNumber, courseCode }) => ({
          personId: personsByStudentNumber.get(studentNumber).id,
          code: courseCode
        })),
        { includeOtherCourseUnits: true }
      )
    : []
  const enrolmentsByPair = new Map((groups || []).map((group) => [key(group.personId, group.code), group.enrolments]))

  const studyRightIds = [
    ...new Set((groups || []).flatMap(({ enrolments }) => (enrolments || []).map(({ studyRightId }) => studyRightId)))
  ].filter(Boolean)
  const studyRights = studyRightIds.length ? await getMultipleStudyRights(studyRightIds) : []

  const earlierAttainments = resolvable.length
    ? await getEarlierAttainmentsWithoutSubstituteCourses(
        resolvable.map(({ studentNumber, courseCode }) => ({ studentNumber, courseCode })),
        { includeOtherCourseUnits: true }
      )
    : []

  const recentlyAccepted = coursesByCode.size ? await fetchRecentlyAccepted(items, coursesByCode) : []

  return {
    studyRights,
    earlierAttainments,
    gradeScales: await getGrades(),
    courseFor: ({ courseCode }) => coursesByCode.get(courseCode),
    personFor: ({ studentNumber }) => personsByStudentNumber.get(studentNumber),
    enrolmentsFor: (person, { courseCode }) => enrolmentsByPair.get(key(person.id, courseCode)) || [],
    attainmentsFor: ({ studentNumber, courseCode }) =>
      (
        earlierAttainments.find((a) => a.studentNumber === studentNumber && a.courseCode === courseCode)?.attainments ||
        []
      )
        .filter((a) => !a.misregistration)
        // Newest first
        .sort((a, b) => moment(b.attainmentDate).diff(moment(a.attainmentDate))),
    recentlyAcceptedFor: ({ studentNumber, credits }, course, gradeScaleId, gradeId) =>
      recentlyAccepted.find(
        (entry) =>
          entry.rawEntry.studentNumber === studentNumber &&
          entry.rawEntry.courseId === course.id &&
          parseFloat(entry.rawEntry.credits?.replace(',', '.')) === credits &&
          entry.gradeScaleId === gradeScaleId &&
          entry.gradeId === gradeId
      )
  }
}

/**
 * Resolves one item: what Suotar is configured for first, then what Sisu knows, then the
 * payload. Reads the context, not the importer -- except getDateWithinStudyright, which falls
 * back to a per-person lookup when the enrolment's own study right did not come back.
 */
const resolveItem = async (item, context) => {
  const { requestItemId, studentNumber, courseCode, enrolmentId, attainmentLanguage } = item
  const attainmentDate = parseAttainmentDate(item.attainmentDate)

  const course = context.courseFor(item)
  const notAllowed = courseNotAllowedReason(course)
  if (notAllowed) return reject(requestItemId, CODES.courseNotAllowed, notAllowed)

  const person = context.personFor(item)
  if (!person) return reject(requestItemId, CODES.personNotFound)

  // The enrolment the caller named in section 2, not whichever one the attainment date
  // happens to match.
  const enrolment = context
    .enrolmentsFor(person, item)
    .find(({ id, state }) => id === enrolmentId && state === ACCEPTED_ENROLMENT_STATE)
  if (!enrolment)
    return reject(
      requestItemId,
      CODES.enrolmentNotFound,
      'No ENROLLED Sisu enrolment was found for this student and course code.'
    )

  const credits = creditRangeFor(enrolment, courseCode)
  if (!credits) {
    return reject(requestItemId, CODES.invalidCredits, `Sisu gives no credit range for course ${courseCode}.`)
  }
  if (!validateCredits({ credits }, item.credits)) {
    return reject(
      requestItemId,
      CODES.invalidCredits,
      `Credits must be between ${credits.min} and ${credits.max} for course ${courseCode}.`
    )
  }

  const gradeScaleId = enrolment.assessmentItem?.gradeScaleId ?? enrolment.courseUnit?.gradeScaleId
  if (gradeScaleId && item.gradeScaleId !== gradeScaleId) {
    return reject(
      requestItemId,
      CODES.gradeScaleMismatch,
      `Grade scale ${item.gradeScaleId} was sent, but the enrolment is graded on ${gradeScaleId}.`
    )
  }

  const grade = gradeOnScale(context.gradeScales, gradeScaleId, item.gradeId)
  if (!grade) return reject(requestItemId, CODES.invalidGradeForGradeScale)

  const creditsAsString = String(item.credits)
  const [previous] = context.attainmentsFor(item)
  const previousAttainment = previous && toAttainment(previous)
  const { earlierAttainments } = context
  // isImprovedGrade matches on student number alone, so it must be handed this course's row
  // only; in a mixed-course batch it would otherwise consult whichever row came back first.
  const courseAttainments = earlierAttainments.filter((a) => a.courseCode === courseCode)

  let validAttainmentDate
  try {
    validAttainmentDate = await getDateWithinStudyright(
      context.studyRights,
      person.id,
      { ...enrolment, credits },
      attainmentDate
    )
  } catch (error) {
    throw serviceUnavailable('Resolving a study right for a courses.mooc.fi import failed', error, { studentNumber })
  }

  // Sisu holds the moved date, so a resubmission is caught only by comparing against it too
  const heldInSisu = [attainmentDate, validAttainmentDate]
    .filter(Boolean)
    .some((date) =>
      identicalCompletionFound(earlierAttainments, studentNumber, courseCode, grade.abbreviation, date, creditsAsString)
    )
  if (heldInSisu) {
    // TODO: return the specific attainment that identicalCompletionFound matched?
    return answer(requestItemId, CODES.duplicateAttainment, { attainment: previousAttainment })
  }

  const recent = context.recentlyAcceptedFor(item, course, gradeScaleId, grade.localId)
  if (recent) {
    return answer(requestItemId, CODES.duplicateAttainment, {
      attainment: {
        id: recent.id,
        type: ASSESSMENT_ITEM_ATTAINMENT_TYPE,
        attainmentDate: moment(recent.completionDate).format('YYYY-MM-DD'),
        gradeScaleId: recent.gradeScaleId,
        gradeId: recent.gradeId
      }
    })
  }

  // Every earlier attainment on the course has to be beaten, not just the latest one.
  if (!isImprovedGrade(courseAttainments, studentNumber, grade.abbreviation, attainmentDate, creditsAsString)) {
    return answer(requestItemId, CODES.notImprovedAttainment, { previousAttainment })
  }

  if (!validAttainmentDate) {
    return reject(requestItemId, CODES.studyRightNotValid)
  }

  return {
    rows: {
      rawEntry: {
        studentNumber,
        grade: grade.abbreviation,
        credits: creditsAsString,
        language: attainmentLanguage,
        attainmentDate: attainmentDate.toDate(),
        // No person graded or reported this. Sisu's acceptor comes from the realisation's
        // responsible persons at send time, so nothing here needs a Suotar user.
        graderId: null,
        reporterId: null,
        courseId: course.id,
        moocfiRequestItemId: requestItemId
      },
      entry: {
        id: generateEntryId(),
        personId: person.id,
        studentName: `${(person.firstNames ?? '').split(' ')[0]} ${person.lastName ?? ''}`,
        email: person.primaryEmail || person.secondaryEmail,
        courseUnitRealisationId: enrolment.courseUnitRealisationId,
        courseUnitRealisationName: enrolment.courseUnitRealisation?.name,
        assessmentItemId: enrolment.assessmentItemId,
        courseUnitId: enrolment.courseUnitId,
        gradeScaleId,
        gradeId: grade.localId,
        // Sisu keeps only the UTC date, which for the first hours after midnight is the day before
        completionDate: asSisuDay(validAttainmentDate).toDate(),
        completionLanguage: attainmentLanguage
      }
    },
    enrolledAt: enrolment.enrolmentDateTime
  }
}

// The acceptors Sisu wants named on the attainments. Suotar does not choose them: they are the
// realisation's own teachers.
const fetchAcceptors = async (resolved) => {
  const realisationIds = [...new Set(resolved.map(({ rows }) => rows.entry.courseUnitRealisationId))].filter(Boolean)
  if (!realisationIds.length) return {}
  try {
    return await getAcceptorPersons(realisationIds)
  } catch (error) {
    throw serviceUnavailable('Fetching acceptors for a courses.mooc.fi import failed', error, {
      realisations: realisationIds.length
    })
  }
}

/**
 * One transaction for the batch. Everything here has already passed every check, so the only
 * way to fail is the database itself -- and then no completion should be left half-written.
 */
const writeAll = async (resolved) => {
  const batchId = `moocfi-${uuidv4()}`
  const transaction = await db.sequelize.transaction()
  try {
    const written = []
    for (const { requestItemId, rows, enrolledAt } of resolved) {
      const rawEntry = await db.raw_entries.create({ ...rows.rawEntry, batchId }, { transaction })
      const entry = await db.entries.create({ ...rows.entry, rawEntryId: rawEntry.id }, { transaction })
      written.push({ requestItemId, entry, enrolledAt })
    }
    await transaction.commit()
    return { batchId, written }
  } catch (error) {
    await transaction.rollback()
    throw error
  }
}

/**
 * `results` are the items already answered; `send` is what the Sisu send needs -- the entries
 * still to reach it, in request order, and the acceptors to name on them. The caller merges
 * the two halves by requestItemId.
 *
 * An item that cannot be registered is answered and costs the others nothing. A failure while
 * resolving writes nothing at all.
 */
const processMoocfiImport = async (items, log = moocfiLogger('/attainments/import')) => {
  let context
  try {
    context = await fetchContext(items)
  } catch (error) {
    throw serviceUnavailable('Fetching the context of a courses.mooc.fi import failed', error, {
      items: items.length
    })
  }

  const results = []

  // Every item resolves before anything is written, so a failure partway leaves nothing behind.
  const resolved = []

  // completionKey -> the attainment id written for it. Only an item that got as far as rows goes
  // in: one answered outright registered nothing, so a repeat of it has nothing to duplicate and
  // reaches that same answer by resolving.
  const attainmentsWrittenInThisBatch = new Map()

  for (const item of items) {
    const completion = completionKey(item)
    const earlierInThisBatch = attainmentsWrittenInThisBatch.get(completion)
    if (earlierInThisBatch) {
      results.push(
        errorItem(item.requestItemId, CODES.duplicateRequestItem, {
          result: {
            submittedAttainmentId: earlierInThisBatch,
            submittedAttainmentType: ASSESSMENT_ITEM_ATTAINMENT_TYPE
          }
        })
      )
      continue
    }

    const { result, rows, enrolledAt } = await resolveItem(item, context)
    if (result) {
      results.push(result)
    } else {
      attainmentsWrittenInThisBatch.set(completion, rows.entry.id)
      resolved.push({ requestItemId: item.requestItemId, rows, enrolledAt })
    }
  }

  const repeats = results.filter(({ code }) => code === CODES.duplicateRequestItem)
  if (repeats.length) {
    log.warn(`${repeats.length} request items repeated a completion the batch already carried`, {
      requestItemIds: repeats.map(({ requestItemId }) => requestItemId)
    })
  }

  const acceptors = await fetchAcceptors(resolved)

  const { batchId, written: toSend } = await writeAll(resolved)

  log.info(`Resolved ${items.length} items, ${toSend.length} to send`, {
    answered: results.length,
    sending: toSend.length,
    ...(toSend.length ? { batchId } : {}),
    codes: _.countBy(results, 'code')
  })

  const order = new Map(items.map(({ requestItemId }, index) => [requestItemId, index]))
  const byRequestOrder = (a, b) => order.get(a.requestItemId) - order.get(b.requestItemId)
  return {
    results: results.sort(byRequestOrder),
    send: { entries: toSend.sort(byRequestOrder), acceptors }
  }
}

module.exports = { processMoocfiImport, parseAttainmentDate }
