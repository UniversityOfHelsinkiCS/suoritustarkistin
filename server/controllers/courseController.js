const logger = require('@server/utils/logger')
const { Op } = require('sequelize')
const _ = require('lodash')
const { isValidCourse } = require('@shared/validators')
const db = require('../models/index')
const { currentVersion, toCourseFields } = require('../utils/sisuCourse')
const { getResponsibles, getCourseUnits } = require('../services/importer')
const {
  getGraderCandidates,
  areValidNewGraders,
  resolveNewGraders,
  responsiblesAmong
} = require('../utils/graderCandidates')

const cleanCourses = (courses) =>
  courses.map((course) => ({
    id: course.id,
    name: course.name,
    courseCode: course.courseCode,
    language: course.language,
    credits: course.credits,
    graders: course.graders,
    gradeScale: course.gradeScale,
    useAsExtra: course.useAsExtra,
    isNewMooc: course.isNewMooc,
    isKopa: course.isKopa,
    minCredits: course.minCredits,
    maxCredits: course.maxCredits,
    acceptorFaculty: course.acceptorFaculty
  }))

const ENTRIES_LOCK = 'completions have been reported on the course'

const coursesWithEntries = async (courseIds, transaction) =>
  new Set(
    (
      await db.raw_entries.findAll({
        where: { courseId: courseIds },
        attributes: ['courseId'],
        group: ['courseId'],
        raw: true,
        transaction
      })
    ).map(({ courseId }) => courseId)
  )

const hasEntries = async (courseId, transaction) => (await coursesWithEntries([courseId], transaction)).size > 0

// Raw entries lock the course code and deletion
const withEntryLocks = async (courses) => {
  const locked = await coursesWithEntries(courses.map(({ id }) => id))
  return cleanCourses(courses).map((course) => ({ ...course, hasEntries: locked.has(course.id) }))
}

// KOPA users keep their courses KOPA and leave the erilliskirjaus and mooc.fi switches to admins
const allowedFields = (user, course) =>
  user.isAdmin ? course : { ..._.omit(course, ['useAsExtra', 'isNewMooc']), isKopa: true }

const trimCode = (course) =>
  typeof course.courseCode === 'string' ? { ...course, courseCode: course.courseCode.trim() } : course

const RESPONSIBLES_ONLY = 'KOPA users can add only the responsible persons of the course in Sisu as graders'

// KOPA users add graders only from the responsible persons of the course in Sisu. Null if they try otherwise.
const checkNewGraders = async (user, courseCode, addedIds, newGraders = [], transaction) => {
  if (user.isAdmin || (!addedIds.length && !newGraders.length)) return newGraders
  return responsiblesAmong(await getResponsibles(courseCode), _.uniq(addedIds), newGraders, transaction)
}

const getCourses = async (req, res) => {
  try {
    const courses = await db.courses.findAll({
      where: req.user.isAdmin ? {} : { isKopa: true },
      include: [
        {
          model: db.users,
          as: 'graders',
          attributes: {
            exclude: ['userCourses', 'createdAt', 'updatedAt']
          },
          through: {
            attributes: []
          }
        }
      ]
    })
    res.status(200).json(await withEntryLocks(courses))
  } catch (e) {
    logger.error(e.message)
    res.status(500).json({ error: 'server went BOOM!' })
  }
}

const gradersInclude = {
  model: db.users,
  as: 'graders',
  attributes: ['id', 'name', 'employeeId', 'uid'],
  through: { attributes: [] }
}

/**
 * The courses a user may report: their own, plus every KOPA course for KOPA users.
 * Graders are included so a KOPA user can pick any grader of the chosen course.
 */
const getUsersCourses = async (req, res) => {
  try {
    const where = req.user.isKopa
      ? { [Op.or]: [{ isKopa: true }, { '$graders.id$': req.user.id }] }
      : { '$graders.id$': req.user.id }
    const ids = (
      await db.courses.findAll({ where, attributes: ['id'], include: [{ ...gradersInclude, attributes: [] }] })
    ).map(({ id }) => id)
    const courses = await db.courses.findAll({ where: { id: ids }, include: [gradersInclude] })
    res.status(200).json(cleanCourses(courses))
  } catch (e) {
    logger.error(e.message)
    res.status(500).json({ error: 'server went BOOM!' })
  }
}

const addCourse = async (req, res) => {
  const transaction = await db.sequelize.transaction()

  try {
    const { graders, newGraders, ...fields } = req.body
    const course = allowedFields(req.user, trimCode(fields))

    if (!isValidCourse({ ...course, graders }) || !areValidNewGraders(newGraders)) {
      await transaction.rollback()
      return res.status(400).json({ error: 'Malformed course data.' })
    }
    const checkedNewGraders = await checkNewGraders(req.user, course.courseCode, graders, newGraders, transaction)
    if (!checkedNewGraders) {
      await transaction.rollback()
      return res.status(403).json({ error: RESPONSIBLES_ONLY })
    }

    const newCourse = await db.courses.create(course, { transaction })
    const newGraderIds = await resolveNewGraders(
      checkedNewGraders,
      { addedBy: req.user, courseCode: course.courseCode },
      transaction
    )
    for (const graderId of _.uniq([...graders, ...newGraderIds])) {
      const user = await db.users.findOne({
        where: {
          id: graderId
        },
        transaction
      })

      await user.addCourse(newCourse, { through: 'users_courses', transaction })
    }

    const newCourseWithGraders = await db.courses.findOne({
      where: { id: newCourse.id },
      transaction,
      include: [
        {
          model: db.users,
          as: 'graders',
          attributes: {
            exclude: ['userCourses', 'createdAt', 'updatedAt']
          },
          through: {
            attributes: []
          }
        }
      ]
    })

    await transaction.commit()
    return res.status(200).json([{ ...cleanCourses([newCourseWithGraders])[0], hasEntries: false }])
  } catch (e) {
    await transaction.rollback()
    if (e.message === 'Validation error') {
      logger.error(`Course with the course code already exists`)
      return res.status(400).json({ error: `Course with the course code already exists` })
    }
    logger.error(e.message)
    return res.status(500).json({ error: 'Creating a new course failed' })
  }
}

const editCourse = async (req, res) => {
  const transaction = await db.sequelize.transaction()
  let committed = false

  try {
    const { graders: graderIds, newGraders, ...fields } = req.body
    const course = allowedFields(req.user, trimCode(fields))

    if (!isValidCourse({ ...course, graders: graderIds }) || !areValidNewGraders(newGraders)) {
      await transaction.rollback()
      return res.status(400).json({ error: 'Malformed course data.' })
    }

    const existing = await db.courses.findByPk(req.params.id, { transaction })
    if (!existing) {
      await transaction.rollback()
      return res.status(400).json({ error: 'id not found.' })
    }
    if (course.courseCode !== existing.courseCode && (await hasEntries(existing.id, transaction))) {
      await transaction.rollback()
      return res.status(400).json({ error: `The course code cannot be changed, ${ENTRIES_LOCK}` })
    }

    const usersCourses = await db.users_courses.findAll({ where: { courseId: existing.id }, transaction })
    // A new course code needs the responsibles of that course
    const keptIds = course.courseCode === existing.courseCode ? usersCourses.map((uc) => uc.userId) : []
    const addedIds = _.difference(graderIds, keptIds)
    const checkedNewGraders = await checkNewGraders(req.user, course.courseCode, addedIds, newGraders, transaction)
    if (!checkedNewGraders) {
      await transaction.rollback()
      return res.status(403).json({ error: RESPONSIBLES_ONLY })
    }

    const [, [updatedCourse]] = await db.courses.update(course, {
      returning: true,
      where: { id: existing.id },
      transaction
    })

    const newGraderIds = await resolveNewGraders(
      checkedNewGraders,
      { addedBy: req.user, courseCode: updatedCourse.courseCode },
      transaction
    )
    const graders = _.uniq([...graderIds, ...newGraderIds])

    const gradersForRemoval = _.difference(
      usersCourses.map((uc) => uc.userId),
      graders
    )

    if (gradersForRemoval.length) {
      for (const graderId of gradersForRemoval) {
        await db.users_courses.destroy({
          where: {
            [Op.and]: [{ user_id: graderId }, { course_id: updatedCourse.id }]
          },
          transaction
        })
      }
    }

    for (const graderId of graders) {
      const user = await db.users.findOne({
        where: {
          id: graderId
        },
        transaction
      })

      if (!usersCourses.find((uc) => uc.userId === graderId)) {
        await user.addCourse(updatedCourse, { through: 'users_courses', transaction })
      }
    }

    await transaction.commit()
    committed = true

    const updatedCourseWithGraders = await db.courses.findOne({
      where: { id: updatedCourse.id },
      include: [
        {
          model: db.users,
          as: 'graders',
          attributes: {
            exclude: ['userCourses', 'createdAt', 'updatedAt']
          },
          through: {
            attributes: []
          }
        }
      ]
    })
    return res.status(200).json(await withEntryLocks([updatedCourseWithGraders]))
  } catch (e) {
    if (!committed) await transaction.rollback()
    if (e.message === 'Validation error') {
      logger.error(`Course with the course code already exists`)
      return res.status(400).json({ error: `Course with the course code already exists` })
    }
    logger.error(e.message)
    res.status(500).json({ error: 'server went BOOM!' })
  }
}

const deleteCourse = async (req, res, next) => {
  try {
    if (await hasEntries(req.params.id)) {
      return res.status(400).json({ error: `The course cannot be deleted, ${ENTRIES_LOCK}` })
    }
    await db.courses.destroy({ where: { id: req.params.id } })
    res.status(200).json({ id: req.params.id })
  } catch (e) {
    next(e)
  }
}

// Someone is waiting on these in the course form
const LOOKUP_TIMEOUT = 15_000

const getCourseResponsibles = async (req, res, next) => {
  try {
    res.send(await getGraderCandidates(await getResponsibles(req.params.courseCode, { timeout: LOOKUP_TIMEOUT })))
  } catch (e) {
    next(e)
  }
}

const getSisuCourse = async (req, res, next) => {
  try {
    const { courseCode } = req.params
    const courseUnit = currentVersion((await getCourseUnits([courseCode], { timeout: LOOKUP_TIMEOUT }))?.[courseCode])
    if (!courseUnit) return res.status(404).json({ error: `${courseCode} was not found in Sisu` })
    res.send(toCourseFields(courseUnit))
  } catch (e) {
    next(e)
  }
}

module.exports = {
  getCourses,
  getUsersCourses,
  addCourse,
  editCourse,
  deleteCourse,
  getCourseResponsibles,
  getSisuCourse
}
