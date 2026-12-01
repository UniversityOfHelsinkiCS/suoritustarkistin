const { Op } = require('sequelize')
const _ = require('lodash')
const logger = require('@server/utils/logger')
const db = require('../models/index')

const ROLE_PREFIX = 'urn:code:course-unit-realisation-responsibility-info-type:'
const ROLE_ORDER = ['responsible-teacher', 'teacher', 'administrative-person']
const roleRank = (role) => (ROLE_ORDER.includes(role) ? ROLE_ORDER.indexOf(role) : ROLE_ORDER.length)

const uidOf = (person) => (person.eduPersonPrincipalName ? person.eduPersonPrincipalName.split('@')[0] : null)

// `responsibles` is importer's `{ [personId]: { person, roles } }`
const peopleOf = (responsibles) =>
  Object.entries(responsibles || {})
    .filter(([, { person }]) => person)
    .map(([personId, { person, roles }]) => ({
      personId,
      name: `${person.firstNames} ${person.lastName}`,
      roles: _.sortBy(
        (roles || []).map((role) => role.replace(ROLE_PREFIX, '')),
        roleRank
      ),
      employeeId: person.employeeNumber || null,
      uid: uidOf(person),
      email: person.primaryEmail || null
    }))

const usersMatching = async (people, transaction) => {
  const employeeIds = people.map(({ employeeId }) => employeeId).filter(Boolean)
  const uids = people.map(({ uid }) => uid).filter(Boolean)
  if (!employeeIds.length && !uids.length) return []
  return db.users.findAll({ where: { [Op.or]: [{ employeeId: employeeIds }, { uid: uids }] }, raw: true, transaction })
}

// Employee number first: logins are matched by it
const findUser = (users, { employeeId, uid }) =>
  (employeeId && users.find((user) => user.employeeId === employeeId)) ||
  (uid && users.find((user) => user.uid === uid)) ||
  null

const suotarRolesOf = (user) =>
  user ? [user.isGrader && 'Grader', user.isAdmin && 'Admin', user.isKopa && 'KOPA'].filter(Boolean) : []

const toGraderCandidates = (people, users) =>
  _.orderBy(
    people.map((person) => {
      const user = findUser(users, person)
      return { ...person, userId: user ? user.id : null, suotarRoles: suotarRolesOf(user) }
    }),
    [({ roles: [topRole] }) => roleRank(topRole), 'name']
  )

const getGraderCandidates = async (responsibles) => {
  const people = peopleOf(responsibles)
  return toGraderCandidates(people, await usersMatching(people))
}

const isNonEmptyString = (value) => typeof value === 'string' && value.length > 0
const isOptionalString = (value) => value === undefined || value === null || typeof value === 'string'

const areValidNewGraders = (newGraders) =>
  newGraders === undefined ||
  (Array.isArray(newGraders) &&
    newGraders.every(
      (grader) =>
        grader &&
        isNonEmptyString(grader.employeeId) &&
        isNonEmptyString(grader.name) &&
        isNonEmptyString(grader.uid) &&
        isOptionalString(grader.email)
    ))

const resolveNewGraders = async (newGraders = [], { admin, courseCode }, transaction) => {
  const users = await usersMatching(newGraders, transaction)
  const ids = []
  for (const { employeeId, uid, name, email } of newGraders) {
    let user = findUser(users, { employeeId, uid })
    if (!user) {
      user = await db.users.create(
        { employeeId, uid, name, email, isGrader: false, isAdmin: false, isKopa: false },
        { transaction }
      )
      users.push(user)
      logger.info({ message: 'Created user without roles as course grader', name, courseCode, admin: admin.name })
    }
    ids.push(user.id)
  }
  return ids
}

module.exports = { peopleOf, toGraderCandidates, getGraderCandidates, areValidNewGraders, resolveNewGraders }
