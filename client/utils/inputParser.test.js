const { test, describe } = require('node:test')
const assert = require('node:assert')

const { parseCSV, parseExtraCSV } = require('./inputParser')

const fields = ({ studentId, grade, credits, language, course, duplicate }) => ({
  studentId,
  grade,
  credits,
  language,
  course,
  duplicate
})

describe('a pasted row', () => {
  for (const [name, separator] of [
    ['comma', ','],
    ['semicolon', ';'],
    ['pipe', '|'],
    ['tab', '\t']
  ]) {
    test(`is split on a ${name}`, () => {
      const [row] = parseCSV(['010000003', '3', '5', 'fi', '', 'TKT10002'].join(separator))

      assert.deepEqual(fields(row), {
        studentId: '010000003',
        grade: '3',
        credits: '5',
        language: 'fi',
        course: 'TKT10002',
        duplicate: false
      })
    })
  }

  test('gets back the leading zero a spreadsheet drops from a student number', () => {
    assert.equal(parseCSV('10000003;3')[0].studentId, '010000003')
  })

  test('has its pass/fail grade written the way Sisu names it', () => {
    assert.deepEqual(
      parseCSV('010000003;hyv\n011000002;Hyl').map(({ grade }) => grade),
      ['Hyv.', 'Hyl.']
    )
  })

  test('takes a date of its own in Finnish format', () => {
    const [row] = parseCSV('010000003;3;;;22.5.2026')

    assert.deepEqual(row.attainmentDate, new Date(2026, 4, 22, 6))
  })
})

describe('a student listed twice', () => {
  test('is a duplicate on the same course', () => {
    assert.deepEqual(
      parseCSV('010000003;3\n010000003;4', 'TKT10002').map(({ duplicate }) => duplicate),
      [true, true]
    )
  })

  test('is not a duplicate on another course', () => {
    assert.deepEqual(
      parseCSV('010000003;3\n010000003;4;;;;TKT10003', 'TKT10002').map(({ duplicate }) => duplicate),
      [false, false]
    )
  })
})

test('an erilliskirjaus paste marks every row as one', () => {
  assert.deepEqual(
    parseExtraCSV('010000003;hyv\n011000002;hyv').map(({ isExtra }) => isExtra),
    [true, true]
  )
})
