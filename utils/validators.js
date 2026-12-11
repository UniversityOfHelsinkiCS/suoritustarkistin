import moment from 'moment'

import { facultyByCode } from './common.js'
// Extension required: node's ESM loader resolves this file too, via require(esm)
import { validate as validateCronExpression } from './cronSchedule.js'

export const SIS_LANGUAGES = ['fi', 'sv', 'en']

export const isValidStudentId = (id) => {
  if (/^0[12]\d{7}$/.test(id)) {
    // is a 9 digit number with leading 01 or 02
    const multipliers = [7, 1, 3, 7, 1, 3, 7]
    const checksum = id
      .substring(1, 8)
      .split('')
      .reduce((sum, curr, index) => (sum + curr * multipliers[index]) % 10, 0)
    return (10 - checksum) % 10 === Number(id[8])
  }
  return false
}

export const isValidOodiDate = (date) =>
  /^(3[01]|[12][0-9]|[1-9]|0[1-9])\.(1[0-2]|[1-9]|0[1-9])\.20[0-9][0-9]$/.test(date) // valid format 29.05.2019

export const isDateObject = (date) => Object.prototype.toString.call(date) === '[object Date]'

export const isValidDate = (date) => {
  if (!date) return false
  if (isDateObject(date)) {
    if (date.getFullYear() > 1999 && date.getFullYear() < 2099) return true
  }
  return false
}

export const isFutureDate = (date) => {
  if (!date) return false
  if (isDateObject(date)) {
    if (date > new Date()) return true
  }
  return false
}

export const isPastDate = (date) => {
  if (!date) return false
  if (isDateObject(date)) {
    if (date < moment().subtract(100, 'days')) return 'past'
  }
  return false
}

export const isValidGrade = (grade) => /^(|-|[0-5]|Hyv\.|Hyl\.)$/.test(grade) // -, 0 to 5, Hyv. or Hyl.

export const isValidHylHyvGrade = (grade) => /^(|Hyv\.|Hyl\.)$/.test(grade) // Hyv. or Hyl.

export const isValidCreditAmount = (credits) => /^[0-9]?[0-9](,[05])?$/.test(credits) // 0,0 to 99,5 in 0,5 steps, including natural numbers

const creditsToNumber = (credits) => parseFloat(String(credits).replace(',', '.'))

// Only a KOPA course can have a credit range; any other course takes whatever its rows say
export const hasCreditRange = (course) => Boolean(course?.isKopa && course.minCredits && course.maxCredits)

const isWithinCreditRange = (course, credits) => {
  if (!hasCreditRange(course)) return true
  const amount = creditsToNumber(credits)
  return amount >= creditsToNumber(course.minCredits) && amount <= creditsToNumber(course.maxCredits)
}

// Worth a warning, not a refusal: the amounts in Suotar can be out of date
export const doesNotMatchCourseCredits = (course, credits) => {
  if (!credits) return false
  if (hasCreditRange(course)) return !isWithinCreditRange(course, credits)
  if (!course?.credits) return false
  return creditsToNumber(credits) !== creditsToNumber(course.credits)
}

const isValidCreditRange = ({ minCredits, maxCredits, credits }) => {
  if (!minCredits && !maxCredits) return true
  if (!isValidCreditAmount(minCredits) || !isValidCreditAmount(maxCredits)) return false
  if (creditsToNumber(minCredits) > creditsToNumber(maxCredits)) return false
  return isWithinCreditRange({ isKopa: true, minCredits, maxCredits }, credits)
}

export const isValidEmailAddress = (address) =>
  /[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?/.test(
    address
  )

const areValidGraders = (graders) => {
  if (!Array.isArray(graders)) return false
  if (!graders.every((grader) => typeof grader === 'number')) return false
  return true
}

const isValidGradeScale = (gradeScale) => {
  if (gradeScale && !['sis-0-5', 'sis-hyl-hyv'].includes(gradeScale)) return false
  return true
}

export const isValidLanguage = (language) => SIS_LANGUAGES.includes(language)

export const isValidCourse = (course) => {
  if (!course.courseCode) return false
  if (!course.name) return false
  if (!isValidLanguage(course.language)) return false
  if (!isValidCreditAmount(course.credits)) return false
  if (!isValidCreditRange(course)) return false
  if (!areValidGraders(course.graders)) return false
  if (!isValidGradeScale(course.gradeScale)) return false
  if (course.acceptorFaculty && !facultyByCode(course.acceptorFaculty)) return false
  return true
}

const isValidRow = (row, date, courseId) => {
  if (row.duplicate) return false
  if (!isValidStudentId(row.studentId)) return false
  if (!row.grade || (row.grade && !isValidGrade(row.grade))) return false
  if ((!row.credits && !courseId && !row.course) || (row.credits && !isValidCreditAmount(row.credits))) return false
  if ((!row.language && !courseId && !row.course) || (row.language && !isValidLanguage(row.language))) return false
  if (
    (row.attainmentDate && !isValidDate(row.attainmentDate) && !isValidOodiDate(row.attainmentDate)) ||
    (!row.attainmentDate && !isValidDate(date))
  )
    return false
  if (!row.course && !courseId) return false
  return true
}

export const areValidNewRawEntries = (rawEntries) => {
  if (!rawEntries) return false
  if (!rawEntries.graderId && !rawEntries.acceptorFaculty) return false
  if (!rawEntries.data) return false
  let allRowsValid = true
  rawEntries.data.forEach((row) => {
    if (!isValidRow(row, rawEntries.date, rawEntries.courseId)) {
      allRowsValid = false
    }
  })
  if (!allRowsValid) return false
  return true
}

export const isValidSchedule = (schedule) => validateCronExpression(schedule)

export const isValidJob = (job) => {
  if (!isValidSchedule(job.schedule)) return false
  if (!job.courseId) return false
  return true
}
