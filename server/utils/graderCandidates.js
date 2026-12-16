const { Op } = require('sequelize')
const _ = require('lodash')
const logger = require('@server/utils/logger')
const db = require('../models/index')
const { getEmployee } = require('../services/importer')

const ROLE_PREFIX = 'urn:code:course-unit-realisation-responsibility-info-type:'
const ROLE_ORDER = ['responsible-teacher', 'teacher', 'administrative-person']
const roleRank = (role) => (ROLE_ORDER.includes(role) ? ROLE_ORDER.indexOf(role) : ROLE_ORDER.length)

const uidOf = (person) => (person.eduPersonPrincipalName ? person.eduPersonPrincipalName.split('@')[0] : null)

const toPerson = (person) => ({
  personId: person.id,
  name: `${person.firstNames} ${person.lastName}`,
  employeeId: person.employeeNumber || null,
  uid: uidOf(person),
  email: person.primaryEmail || null
})

// `responsibles` is importer's `{ [personId]: { person, roles } }`
const peopleOf = (responsibles) =>
  Object.entries(responsibles || {})
    .filter(([, { person }]) => person)
    .map(([personId, { person, roles }]) => ({
      ...toPerson(person),
      personId,
      roles: _.sortBy(
        (roles || []).map((role) => role.replace(ROLE_PREFIX, '')),
        roleRank
      )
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

const withUserIds = (people, users) =>
  people.map((person) => {
    const user = findUser(users, person)
    return { ...person, userId: user ? user.id : null }
  })

const toGraderCandidates = (people, users) =>
  _.orderBy(withUserIds(people, users), [({ roles: [topRole] }) => roleRank(topRole), 'name'])

const getGraderCandidates = async (responsibles) => {
  const people = peopleOf(responsibles)
  return toGraderCandidates(people, await usersMatching(people))
}

// In importer's order, which puts the closest matches first
const getSearchCandidates = async (persons) => {
  const people = persons.map((person) => ({ ...toPerson(person), roles: [] }))
  return withUserIds(people, await usersMatching(people))
}

const isNonEmptyString = (value) => typeof value === 'string' && value.length > 0

// The rest of a new grader is taken from Sisu
const areValidNewGraders = (newGraders) =>
  newGraders === undefined ||
  (Array.isArray(newGraders) && newGraders.every((grader) => grader && isNonEmptyString(grader.employeeId)))

// Null if anyone is not an employee in Sisu
const employeesInSisu = async (employeeIds, options) => {
  if (!employeeIds.every(Boolean)) return null
  const persons = await Promise.all(employeeIds.map((employeeId) => getEmployee(employeeId, options)))
  return persons.every(Boolean) ? persons.map(toPerson) : null
}

/**
 * The new graders as Sisu has them, looked up by employee number alone so a request cannot pair
 * one person's number with another's username. Null if anyone has no username in Sisu.
 */
const newGradersFromSisu = async (newGraders = [], options) => {
  const people = await employeesInSisu(_.uniq(newGraders.map(({ employeeId }) => employeeId)), options)
  if (!people || !people.every(({ uid }) => uid)) return null
  return people.map(({ employeeId, uid, name, email }) => ({ employeeId, uid, name, email }))
}

// `userIds` must be unique
const areUsersInSisu = async (userIds, transaction, options) => {
  const users = await db.users.findAll({ where: { id: userIds }, attributes: ['employeeId'], raw: true, transaction })
  return (
    users.length === userIds.length &&
    Boolean(
      await employeesInSisu(
        users.map(({ employeeId }) => employeeId),
        options
      )
    )
  )
}

const resolveNewGraders = async (newGraders = [], { addedBy, courseCode }, transaction) => {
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
      logger.info({ message: 'Created user without roles as course grader', name, courseCode, addedBy: addedBy.name })
    }
    ids.push(user.id)
  }
  return ids
}

module.exports = {
  peopleOf,
  toGraderCandidates,
  getGraderCandidates,
  getSearchCandidates,
  areValidNewGraders,
  newGradersFromSisu,
  areUsersInSisu,
  resolveNewGraders
}
