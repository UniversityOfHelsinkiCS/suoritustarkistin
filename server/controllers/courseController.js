const logger = require('@server/utils/logger')
const { Op } = require('sequelize')
const _ = require('lodash')
const { isValidCourse } = require('@shared/validators')
const db = require('../models/index')
const { getResponsibles } = require('../services/importer')
const { getGraderCandidates, areValidNewGraders, resolveNewGraders } = require('../utils/graderCandidates')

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
    maxCredits: course.maxCredits
  }))

const getCourses = async (req, res) => {
  try {
    const courses = await db.courses.findAll({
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
    res.status(200).json(cleanCourses(courses))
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
    const { graders, newGraders, ...course } = req.body

    if (!isValidCourse({ ...course, graders }) || !areValidNewGraders(newGraders)) {
      await transaction.rollback()
      return res.status(400).json({ error: 'Malformed course data.' })
    }

    const newCourse = await db.courses.create(course, { transaction })
    const newGraderIds = await resolveNewGraders(
      newGraders,
      { admin: req.user, courseCode: course.courseCode },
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
    return res.status(200).json(cleanCourses([newCourseWithGraders]))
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
    const { graders: graderIds, newGraders, ...course } = req.body

    if (!isValidCourse({ ...course, graders: graderIds }) || !areValidNewGraders(newGraders)) {
      await transaction.rollback()
      return res.status(400).json({ error: 'Malformed course data.' })
    }

    const [rows, [updatedCourse]] = await db.courses.update(course, {
      returning: true,
      where: { id: req.params.id },
      transaction
    })

    if (rows) {
      const newGraderIds = await resolveNewGraders(
        newGraders,
        { admin: req.user, courseCode: updatedCourse.courseCode },
        transaction
      )
      const graders = _.uniq([...graderIds, ...newGraderIds])
      const usersCourses = await db.users_courses.findAll({
        where: {
          courseId: updatedCourse.id
        },
        transaction
      })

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
      return res.status(200).json(cleanCourses([updatedCourseWithGraders]))
    }

    await transaction.rollback()
    return res.status(400).json({ error: 'id not found.' })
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

const unsentEntries = async (id) => {
  const rawEntries = await db.raw_entries.findAll({
    where: {
      courseId: id
    },
    include: [
      { model: db.entries, as: 'entry' },
      { model: db.extra_entries, as: 'extraEntry' }
    ]
  })
  const notSentYet = rawEntries.filter(({ entry, extraEntry }) => !(entry?.sent || extraEntry?.sent))
  return notSentYet.map((rawEntry) => rawEntry.id)
}

const confirmDeletion = async (req, res) => {
  try {
    const unsent = await unsentEntries(req.params.id)
    res.status(200).json({ unsent: unsent.length })
  } catch {
    res.status(500).json({ error: 'Server went BOOM!' })
  }
}

const deleteCourse = async (req, res) => {
  const transaction = await db.sequelize.transaction()
  try {
    const unsent = await unsentEntries(req.params.id)
    await db.raw_entries.destroy({ where: { id: unsent }, transaction })
    await db.courses.destroy({ where: { id: req.params.id }, transaction })
    transaction.commit()
    res.status(200).json({ id: req.params.id })
  } catch {
    transaction.rollback()
    res.status(500).json({ error: 'Server went BOOM!' })
  }
}

const getCourseResponsibles = async (req, res, next) => {
  try {
    res.send(await getGraderCandidates(await getResponsibles(req.params.courseCode)))
  } catch (e) {
    next(e)
  }
}

module.exports = {
  getCourses,
  getUsersCourses,
  addCourse,
  editCourse,
  confirmDeletion,
  deleteCourse,
  getCourseResponsibles
}
