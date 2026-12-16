/* oxlint-disable no-console */
const express = require('express')
const app = express()
const port = process.env.PORT || 3000

const mock = require('./data.json')

app.use(express.json())

// The fixtures know a few course units and a study right for one student. Anything else asked
// for gets a copy of TKT21015 or that study right, so any course and student can be tried in dev.
const courseUnitsFor = (codes = []) =>
  Object.fromEntries(
    codes.map((code) => [
      code,
      mock.courseUnits[code] || mock.courseUnits.TKT21015.map((unit) => ({ ...unit, id: `hy-CU-dev-${code}`, code }))
    ])
  )

const studyRightsFor = (personIds = []) => {
  const known = new Set(mock.studyRightsByPeron.map(({ personId }) => personId))
  const template = mock.studyRightsByPeron.filter(({ personId }) => personId === mock.studyRightsByPeron[0].personId)
  const copies = personIds
    .filter((personId) => !known.has(personId))
    .flatMap((personId) => template.map((right) => ({ ...right, id: `${right.id}-${personId}`, personId })))
  return mock.studyRightsByPeron.concat(copies)
}

// Everyone the fixtures name as a person, the fixture employee first so reports keep their verifier
const people = [
  ...mock.employees,
  ...Object.values(mock.responsibles).map(({ person }) => person),
  ...mock.persons
].filter((person) => person.employeeNumber)

const fold = (text) =>
  text
    .toLowerCase()
    .replace(/[åä]/g, 'a')
    .replace(/ö/g, 'o')

// Like importer: employees with a username whose names, username or email contain every word
const searchPersons = (search = '') => {
  const words = fold(search).split(/\s+/).filter(Boolean)
  return people.filter(
    (person) =>
      person.eduPersonPrincipalName &&
      words.every((word) =>
        fold(
          [person.firstNames, person.lastName, person.eduPersonPrincipalName, person.primaryEmail].join(' ')
        ).includes(word)
      )
  )
}

app.get('/grades', (req, res) => res.send(mock.grades))
app.post('/students', (req, res) => res.send(mock.students))
// Any other employee number resolves to the one fixture employee, so every dev user can grade
app.get('/employees/:employeeNumber', (req, res) => {
  const { employeeNumber } = req.params
  const known = people.find((person) => person.employeeNumber === employeeNumber)
  if (known) return res.send([known])
  return res.send(mock.employees.map((employee) => ({ ...employee, employeeNumber })))
})
app.post('/suotar/enrolments/', (req, res) => res.send(mock.enrolments))
app.post('/suotar/study-rights/', (req, res) => res.send(mock.studyRights))
app.post('/suotar/course-units/', (req, res) => res.send(courseUnitsFor(req.body)))
app.post('/suotar/study-rights-by-person/', (req, res) => res.send(studyRightsFor(req.body)))
app.post('/suotar/acceptors/', (req, res) => res.send(mock.acceptors))
app.get('/suotar/responsibles/:courseCode', (req, res) => res.send(mock.responsibles))
app.get('/suotar/persons', (req, res) => res.send(searchPersons(req.query.search)))
app.post('/suotar/attainments/', (req, res) => res.send(mock.attainments))
app.post('/suotar/', (req, res) => res.send([]))
app.post('/suotar/send/course-unit-attainment/', (req, res) => res.send([]))

app.listen(port, () => {
  console.log(`Importer mock http://localhost:${port}`)
})
