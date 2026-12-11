/**
 * The Sisu send path, against a real database and a real local HTTP server rather than a
 * mocked axios. The regression these exist for was a `JSON.stringify` of a genuine axios
 * error, which is circular via request -> agent -> socket -> _httpMessage; a mocked client
 * returning a plain object would not reproduce it.
 *
 * The invariant: if Sisu accepted the attainments, the entries end up recorded as sent, and
 * nothing that might not have reached Sisu is.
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
  stopImporter
} = require('../test/helpers')

const db = require('@server/models')
const attainmentsToSisu = require('./sendToSisu')

const SEND_PATH = '/suotar/'

let user

const entry = async (id) => {
  const rawEntry = await db.raw_entries.create({
    studentNumber: '011000002',
    batchId: 'TKT10002-batch',
    grade: '3',
    credits: '5,0',
    language: 'fi',
    attainmentDate: new Date('2021-08-09')
  })
  return db.entries.create({
    id,
    personId: 'person-1',
    courseUnitRealisationId: 'cur-1',
    assessmentItemId: 'ai-1',
    completionLanguage: 'fi',
    courseUnitId: 'cu-1',
    gradeScaleId: 'sis-0-5',
    gradeId: '3',
    completionDate: '2021-08-09',
    rawEntryId: rawEntry.id
  })
}

// Sisu names what it refused by id
const refusing = (id) => [400, { failingIds: [id], violations: { [id]: [{ messageTemplate: '{bad}' }] } }]

const respond = (send) =>
  importer.respondByPath(
    { '/suotar/acceptors': { 'cur-1': [] }, [SEND_PATH]: [] },
    (url) => url === SEND_PATH && send()
  )

const sends = () => importer.requests.filter(({ url }) => url === SEND_PATH)

const send = (entryIds, extra = {}) => attainmentsToSisu('entries', { user, body: { entryIds }, ...extra })

const stateOf = async (id) => (await db.entries.findByPk(id)).get({ plain: true })

before(async () => {
  await connectDatabase()
  await startImporter()
})
after(async () => {
  await stopImporter()
  await disconnectDatabase()
})
beforeEach(async () => {
  await truncateDatabase()
  importer.reset()
  user = await db.users.create({ name: 'Tester', uid: 'tester', employeeId: '7001', isGrader: true })
  respond(() => false)
})

test('records the entry as sent when Sisu accepts it', async () => {
  await entry('entry-1')

  const [status, body] = await send(['entry-1'])

  assert.equal(status, 200)
  assert.equal(body.message, 'success')
  assert.equal(sends().length, 1)
  const sent = await stateOf('entry-1')
  assert.equal(sent.sendState, 'ACCEPTED')
  assert.ok(sent.sent)
  assert.equal(sent.errors, null)
  assert.equal(sent.senderId, user.id)
})

test('reports a failure without crashing when the connection drops after the POST', async () => {
  await entry('entry-1')
  const answer = importer.handle
  importer.handle = (req, res) => (req.url === SEND_PATH ? req.socket.destroy() : answer(req, res))

  // Must not reject: serialising the circular axios error whole would throw inside the catch
  const [status, body] = await send(['entry-1'])

  assert.equal(status, 400)
  assert.equal(body.genericError, true)
  assert.match(body.message, /ECONNRESET|socket hang up/)
  const attempted = await stateOf('entry-1')
  assert.equal(attempted.sendState, 'ATTEMPTED', 'it may have reached Sisu, so it is not unsent either')
  assert.equal(attempted.sent, null)
})

/**
 * Nothing else bounds the send: the importer sets no timeout on its own call to Sisu. The
 * stand-in answers late rather than never, so dropping the timeout fails the assertions instead
 * of leaving a request pending that no `after` hook can clean up.
 */
test('gives up on a send that outlives the timeout it was given', async () => {
  await entry('entry-1')
  const answer = importer.handle
  importer.handle = (req, res) =>
    req.url === SEND_PATH ? setTimeout(() => !res.destroyed && res.end('[]'), 200) : answer(req, res)

  const [status, body] = await send(['entry-1'], { timeout: 50 })

  assert.equal(status, 400)
  assert.equal(body.genericError, true)
  const attempted = await stateOf('entry-1')
  assert.equal(attempted.sendState, 'ATTEMPTED')
  assert.equal(attempted.sent, null)
})

test('writes what Sisu objected to back on the entry it refused', async () => {
  await entry('entry-1')
  respond(() => refusing('entry-1'))

  const [status, body] = await send(['entry-1'])

  assert.equal(status, 400)
  assert.equal(typeof body.message, 'string', 'the caller destructures the body on every path')
  const refused = await stateOf('entry-1')
  assert.equal(refused.sendState, 'REJECTED')
  assert.match(JSON.stringify(refused.errors), /\{bad\}/)
})

// The retry sends what Sisu did not refuse, and Sisu may refuse that too
test('records a rejection from the retry send too', async () => {
  await entry('entry-1')
  await entry('entry-2')
  respond(() => refusing(sends().length === 1 ? 'entry-1' : 'entry-2'))

  const [status] = await send(['entry-1', 'entry-2'])

  assert.equal(status, 400)
  assert.equal(sends().length, 2, 'the entry Sisu did not name is sent a second time')
  assert.equal((await stateOf('entry-1')).sendState, 'REJECTED')
  assert.equal((await stateOf('entry-2')).sendState, 'REJECTED')
})

test('sends an entry Sisu refused again, but not one it accepted', async () => {
  await entry('entry-1')
  await entry('entry-2')
  respond(() => sends().length === 1 && refusing('entry-1'))
  await send(['entry-1', 'entry-2'])
  importer.requests = []

  await send(['entry-1', 'entry-2'])

  assert.deepEqual(
    sends().map(({ body }) => body.map(({ id }) => id)),
    [['entry-1']]
  )
})

// Node 19+ turns on keepAlive for the global agent, which reuses sockets the importer may
// already have closed. config/httpAgents.js opts back out.
test('opens a fresh connection per request rather than pooling', async () => {
  await entry('entry-1')
  const sockets = new Set()
  const answer = importer.handle
  importer.handle = (req, res) => {
    if (req.url === SEND_PATH) sockets.add(req.socket)
    answer(req, res)
  }

  await send(['entry-1'])
  await db.entries.update({ sent: null }, { where: { id: 'entry-1' } })
  await send(['entry-1'])

  assert.equal(sends().length, 2)
  assert.equal(sockets.size, 2, 'each POST uses its own connection')
})

test('names the grader as the acceptor of an erilliskirjaus on a course no longer KOPA, whatever faculty it kept', async () => {
  const course = await db.courses.create({
    courseCode: 'TKT90001',
    name: 'Erillisopinnot',
    language: 'fi',
    credits: '5,0',
    acceptorFaculty: 'H50'
  })
  const rawEntry = await db.raw_entries.create({
    studentNumber: '011000002',
    batchId: 'TKT90001-batch',
    grade: '4',
    credits: '5,0',
    language: 'fi',
    attainmentDate: new Date('2021-08-09'),
    courseId: course.id
  })
  await db.extra_entries.create({
    id: 'extra-1',
    personId: 'person-1',
    verifierPersonId: 'grader-1',
    completionDate: '2021-08-09',
    completionLanguage: 'fi',
    courseUnitId: 'cu-1',
    gradeScaleId: 'sis-0-5',
    gradeId: '4',
    rawEntryId: rawEntry.id
  })

  await attainmentsToSisu('extra_entries', { user, body: { extraEntryIds: ['extra-1'] } })

  const [extraSend] = importer.requests.filter(({ url }) => url === '/suotar/send/course-unit-attainment')
  assert.deepEqual(extraSend.body[0].acceptorPersons, [
    { roleUrn: 'urn:code:attainment-acceptor-type:approved-by', personId: 'grader-1' }
  ])
})
