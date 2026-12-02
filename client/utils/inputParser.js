import _ from 'lodash'

// Relative, with the extension: node:test loads this file without Vite's aliases
import { isDateObject, isValidDate, isValidOodiDate, isValidStudentId } from '../../utils/validators.js'

const SEPARATORS = [',', ';', '|', '\t']

const detectSeparator = (row) => {
  const positions = SEPARATORS.map((separator) => row.indexOf(separator)).filter((index) => index !== -1)
  if (!positions.length) return ','
  return row[Math.min(...positions)]
}

const markDuplicates = (data, defaultCourse) => {
  if (!data) return []
  const indexes = data.map((row, index) => ({
    index,
    studentnumber: row.studentId,
    course: row.course.length ? row.course : defaultCourse
  }))

  let duplicates = []
  const grouped = _.groupBy(indexes, 'studentnumber')
  for (const [studentnumber, completions] of Object.entries(grouped)) {
    for (const { course, index } of completions) {
      if (completions.some((c) => c.course === course && c.index !== index)) {
        duplicates = [...duplicates, studentnumber]
      }
    }
  }

  return data.map((row) =>
    duplicates.includes(row.studentId) ? { ...row, duplicate: true } : { ...row, duplicate: false }
  )
}

const formatDate = (date) => {
  if (!date) return undefined
  if (isDateObject(date) && isValidDate(date)) {
    // Use 12 PM to avoid off by one day -errors in frontend
    const newDay = new Date(date.getYear(), date.getMonth() + 1, date.getDate(), 6)
    return newDay
  }
  if (!isDateObject(date) && isValidOodiDate(date)) {
    const parts = date.split('.')
    // Use 12 PM to avoid off by one day -errors in frontend
    const newDay = new Date(parts[2], Number(parts[1]) - 1, parts[0], 6)
    return newDay
  }
  return date.trim()
}

const formatGrade = (grade, defaultGrade) => {
  if (!grade && defaultGrade) return 'Hyv.'
  if (!grade) return undefined
  const trimmedGrade = grade.trim()
  if (['Hyv', 'hyv', 'hyv.', 'Hyv.'].includes(trimmedGrade)) return 'Hyv.'
  if (['Hyl', 'hyl', 'hyl.', 'Hyl.'].includes(trimmedGrade)) return 'Hyl.'
  return trimmedGrade
}

const addLeadingZero = (studentnumber) => {
  if (isValidStudentId(`0${studentnumber.trim()}`)) return `0${studentnumber}`
  return studentnumber
}

const toRawEntry = (studentId, grade, credits, language, attainmentDate, course, uid) => ({
  studentId: addLeadingZero(studentId).trim(),
  batchId: '',
  grade: formatGrade(grade),
  credits: credits && credits.trim(),
  language: language && language.trim(),
  attainmentDate: formatDate(attainmentDate),
  graderId: '',
  reporterId: '',
  course: course ? course.trim() : '',
  uid
})

export const parseCSV = (string, defaultCourse) => {
  if (!string) return []
  const rows = string.trim().split('\n')
  const data = rows.map((row) => {
    const [studentId, grade, credits, language, attainmentDate, course, uid] = row.split(detectSeparator(row))
    return toRawEntry(studentId, grade, credits, language, attainmentDate, course, uid)
  })
  return markDuplicates(data, defaultCourse)
}

export const parseExtraCSV = (string, defaultCourse) => {
  if (!string) return []
  const rows = string.trim().split('\n')
  const data = rows.map((row) => {
    const [studentId, grade, credits, language, attainmentDate, course, uid] = row.split(detectSeparator(row))
    return { ...toRawEntry(studentId, grade, credits, language, attainmentDate, course, uid), isExtra: true }
  })
  return markDuplicates(data, defaultCourse)
}
