const logger = require('@server/utils/logger')
const Sentry = require('@sentry/node')
const { canReport } = require('@shared/common')
const { inProduction } = require('./common')
const db = require('../models/index')
const sendNewUserEmail = require('./sendNewUserEmail')
const { sendSentryError } = require('./sentry')

// Graders added from Sisu exist before their first login, so findOrCreate never sees them as
// new. The conditional update lets only one of the first page load's parallel requests claim it.
const isFirstLoginWithoutRoles = async (user) => {
  if (user.lastLogin || canReport(user)) return false
  const [claimed] = await db.users.update({ lastLogin: new Date() }, { where: { id: user.id, lastLogin: null } })
  return claimed === 1
}

const parseUser = async (req, res, next) => {
  if (req.headers.employeenumber) {
    try {
      const [user, created] = await db.users.findOrCreate({
        where: {
          employeeId: req.headers.employeenumber
        },
        defaults: {
          uid: req.headers.uid,
          email: req.headers.mail,
          name: `${req.headers.givenname} ${req.headers.sn}`,
          isGrader: !!(req.headers.employeenumber === 'grader' && !inProduction),
          isAdmin: !!(req.headers.employeenumber === 'admin' && !inProduction),
          lastLogin: new Date()
        }
      })
      if (created || (await isFirstLoginWithoutRoles(user))) {
        logger.info(`New user: ${user.name}, ${user.email}`)
        sendNewUserEmail(user)
      }
      user.update({ lastLogin: new Date() })
      req.user = user
    } catch (error) {
      // Swallowed on purpose so the request continues, but it leaves the user
      // unauthenticated for reasons they cannot see, so it needs reporting.
      logger.error({ message: `Database error: ${error.message}`, stack: error.stack })
      sendSentryError('parseUser database error', error, { uid: req.headers.uid })
    }
  }
  next()
}

const currentUser = async (req, res, next) => {
  if (req.user && req.user.isAdmin) {
    const loggedInAs = req.headers['x-admin-logged-in-as']
    if (loggedInAs) {
      const fakeUser = await db.users.findOne({
        where: { employeeId: loggedInAs }
      })

      req.user = fakeUser
    }
  }
  next()
}

const errorMiddleware = (req, res, next) => {
  const oldWrite = res.write
  const oldEnd = res.end

  const chunks = []

  res.write = function (chunk) {
    chunks.push(chunk)
    return oldWrite.apply(res, arguments)
  }

  res.end = function (chunk) {
    if (chunk) chunks.push(chunk)

    const { statusCode } = res
    if (statusCode >= 400 && req.headers.uid !== 'ohj_tosk') {
      let body
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      } catch {
        body = ''
      }
      const { originalUrl, method, query } = req
      const errorMsg = body.error || ''
      const message = `Response ${originalUrl} failed with status code ${statusCode} - ${errorMsg}`
      logger.info({ originalUrl, body: JSON.stringify(body), method, query, message })

      if (statusCode >= 500)
        Sentry.withScope((scope) => {
          scope.setUser(req.user ? req.user.get({ plain: true }) : null)
          scope.setExtras({
            originalUrl,
            body: JSON.stringify(body),
            method,
            query
          })
          Sentry.captureMessage(message)
        })
    }
    oldEnd.apply(res, arguments)
  }

  next()
}

const paginateMiddleware = (req, res, next) => {
  const { offset } = req.query
  if (!offset) req.offset = 0
  else req.offset = Number(offset) || 0
  next()
}

const useFilters = (req, res, next) => {
  const { student, course, errors, noEnrollment, status, adminmode, notSent } = req.query
  // Non-admins see the reports they grade and the ones they reported, e.g. a KOPA user for another grader
  const ownerId = !req.user.isAdmin ? req.user.id : null
  const reporterId = req.user.isAdmin && adminmode === 'false' ? req.user.id : null
  const filters = {
    student: student || null,
    courseId: course || null,
    errors: errors === 'true',
    notSent: notSent === 'true',
    noEnrollment: noEnrollment === 'true',
    status: null,
    ownerId,
    reporterId
  }
  if (status && ['NOT_REGISTERED', 'PARTLY_REGISTERED', 'REGISTERED'].includes(status.toUpperCase()))
    filters.status = status.toUpperCase()
  req.filters = filters
  next()
}

const requestLogger = (req, res, next) => {
  logger.info(`Method: ${req.method}`)
  logger.info(`Path: ${req.path}`)
  logger.info(`Body: ${JSON.stringify(req.body)}`)
  logger.info(`User: ${req.headers.employeenumber}`)
  logger.info('---')
  next()
}

module.exports = {
  requestLogger,
  parseUser,
  currentUser,
  errorMiddleware,
  paginateMiddleware,
  useFilters
}
