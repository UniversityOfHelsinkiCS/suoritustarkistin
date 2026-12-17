/**
 * Spec section 3: POST /api/attainments/import.
 *
 * processMoocfiImport resolves and stores; this sends what survived to Sisu and turns the
 * outcome into one result per request item.
 */

const db = require('@server/models/index')
const attainmentsToSisu = require('@server/utils/sendToSisu')
const { processMoocfiImport, parseAttainmentDate } = require('@server/scripts/processMoocfiImport')
const { batchHandler, IMPORT_BATCH_SIZE } = require('@server/utils/batchApi')
const { CODES, okItem, errorItem } = require('@server/utils/moocfiResults')
const { ASSESSMENT_ITEM_ATTAINMENT_TYPE, asSisuDay } = require('@server/utils/sisuAttainmentRules')
const sisuErrorMessages = require('@shared/sisuErrorMessages.json')

// No person is sending these; the name only exists so the send is identifiable in the logs.
const SENDER = { uid: 'moocfi-api', name: 'courses.mooc.fi' }

// Faster timeout for Sisu send than the internal systems
const SEND_TIMEOUT_MS = 30_000

const isBlank = (value) => typeof value !== 'string' || !value

const validateItem = (item) => {
  const strings = [
    'studentNumber',
    'courseCode',
    'enrolmentId',
    'attainmentDate',
    'attainmentLanguage',
    'gradeScaleId',
    'gradeId'
  ]
  for (const field of strings) {
    if (isBlank(item[field])) return `${field} must be a non-empty string.`
  }
  if (!Number.isFinite(item.credits)) return 'credits must be a number.'
  if (!parseAttainmentDate(item.attainmentDate).isValid()) {
    return 'attainmentDate must be an ISO 8601 timestamp with an offset.'
  }
  return undefined
}

const describeViolations = (errors) => {
  const violations = Array.isArray(errors) ? errors : Object.values(errors || {}).flat()
  const described = violations
    .map((violation) =>
      typeof violation === 'string'
        ? violation
        : sisuErrorMessages[violation?.messageTemplate] ||
          violation?.message ||
          violation?.messageTemplate ||
          JSON.stringify(violation)
    )
    .filter(Boolean)
    .join('; ')
  return described ? `Sisu rejected the attainment: ${described}` : 'Sisu rejected the attainment.'
}

/**
 * The entry's own state says how the send went, not attainmentsToSisu's return value: that
 * answers 400 for the batch even when its retry got the rest of the attainments through.
 *
 * Anything not settled is answered as a timeout, with the id, which is what section 4 needs to
 * find out what became of it.
 */
const outcomeFor = (requestItemId, entryId, row, log) => {
  if (row?.sendState === 'REJECTED') {
    return errorItem(requestItemId, CODES.sisuValidationFailed, { message: describeViolations(row.errors) })
  }

  const result = { submittedAttainmentId: entryId, submittedAttainmentType: ASSESSMENT_ITEM_ATTAINMENT_TYPE }
  if (row?.sendState === 'ACCEPTED') return okItem(requestItemId, CODES.sent, result)

  log.warn(`Entry ${entryId} did not settle in Sisu`, {
    entryId,
    requestItemId,
    sendState: row?.sendState ?? null
  })
  return errorItem(requestItemId, CODES.sisuTimeout, { result })
}

// The acceptors come with the entries rather than being looked up here, so that the send has
// nothing left to fail at but the send itself.
const sendToSisu = async (sending, acceptors, log) => {
  const entryIds = sending.map(({ entry }) => entry.id)
  const [status, body] = await attainmentsToSisu('entries', {
    user: SENDER,
    body: { entryIds },
    acceptors,
    timeout: SEND_TIMEOUT_MS
  })
  log.info('Sent a courses.mooc.fi import to Sisu', { amount: entryIds.length, status, body })
}

const readRows = async (sending) => {
  const ids = sending.map(({ entry }) => entry.id)
  const rows = await db.entries.findAll({ where: { id: ids }, attributes: ['id', 'sendState', 'errors'] })
  return new Map(rows.map((row) => [row.id, row]))
}

const ENROLMENT_RIGHT_NOT_VALID_YET =
  '{fi.helsinki.otm.ori.validation.ValidAttainmentEnrolmentRight.enrolmentRightNotValidOnAttainmentDate}'

// Sisu refuses an attainment dated before its enrolment right is valid. The right is taken to start
// on the day of the enrolment made through it, so such an attainment is sent once more on that
// day; any other refusal, and every student without an enrolment right, keeps the completion's
// own date.
const refusedBeforeEnrolment = (row, { entry, enrolledAt }) =>
  row?.sendState === 'REJECTED' &&
  Object.values(row.errors || {}).some((violation) => violation?.messageTemplate === ENROLMENT_RIGHT_NOT_VALID_YET) &&
  Boolean(enrolledAt) &&
  asSisuDay(enrolledAt).isAfter(entry.completionDate)

const moveToEnrolmentDay = async (sending, log) => {
  for (const { entry, enrolledAt } of sending) {
    await db.entries.update(
      { completionDate: asSisuDay(enrolledAt).toDate(), sendState: 'NOT_SENT', sent: null, errors: null },
      { where: { id: entry.id } }
    )
  }
  log.info('Moved attainments refused before the enrolment right to the day of the enrolment', {
    entryIds: sending.map(({ entry }) => entry.id)
  })
}

const importAttainments = batchHandler(
  async (items, log) => {
    const { results, send } = await processMoocfiImport(items, log)

    if (send.entries.length) {
      await sendToSisu(send.entries, send.acceptors, log)
      let rowById = await readRows(send.entries)

      const redate = send.entries.filter((sending) => refusedBeforeEnrolment(rowById.get(sending.entry.id), sending))
      if (redate.length) {
        await moveToEnrolmentDay(redate, log)
        await sendToSisu(redate, send.acceptors, log)
        rowById = await readRows(send.entries)
      }

      for (const { requestItemId, entry } of send.entries) {
        results.push(outcomeFor(requestItemId, entry.id, rowById.get(entry.id), log))
      }
    }

    const order = new Map(items.map(({ requestItemId }, index) => [requestItemId, index]))
    return results.sort((a, b) => order.get(a.requestItemId) - order.get(b.requestItemId))
  },
  validateItem,
  IMPORT_BATCH_SIZE
)

module.exports = { importAttainments }
