const _ = require('lodash')
const { SIS_LANGUAGES, isValidCreditAmount } = require('@shared/validators')
const { gradeScales } = require('@shared/common')

const LANGUAGE_PREFIX = 'urn:code:language:'

const startOf = ({ validityPeriod }) => new Date(validityPeriod?.startDate ?? 0).getTime()

const isValidAt = (courseUnit, now) => {
  const endDate = courseUnit.validityPeriod?.endDate
  return startOf(courseUnit) <= now && (!endDate || now < new Date(endDate).getTime())
}

// A course code has a version per validity period: the one valid now, else the newest
const currentVersion = (courseUnits, now = Date.now()) =>
  (courseUnits || []).find((courseUnit) => isValidAt(courseUnit, now)) || _.maxBy(courseUnits, startOf) || null

// Sisu credits are numbers; anything Suotar cannot store is left for the user
const toCredits = (amount) => {
  if (typeof amount !== 'number') return null
  const credits = String(amount).replace('.', ',')
  return isValidCreditAmount(credits) ? credits : null
}

const languageOf = ({ possibleAttainmentLanguages }) => {
  const languages = (possibleAttainmentLanguages || [])
    .map((urn) => urn.replace(LANGUAGE_PREFIX, ''))
    .filter((language) => SIS_LANGUAGES.includes(language))
  return languages.includes('fi') ? 'fi' : languages[0] || null
}

/**
 * Course form fields from a Sisu course unit. A credit range gives no default credits, since
 * guessing one would silently credit rows that lack their own.
 */
const toCourseFields = (courseUnit) => {
  const min = courseUnit.credits?.min ?? courseUnit.credits?.max
  const max = courseUnit.credits?.max ?? min
  const isRange = min !== max
  const { fi, en, sv } = courseUnit.name || {}
  return {
    name: fi || en || sv || null,
    language: languageOf(courseUnit),
    credits: isRange ? null : toCredits(min),
    minCredits: isRange ? toCredits(min) : null,
    maxCredits: isRange ? toCredits(max) : null,
    gradeScale: gradeScales.some(({ value }) => value === courseUnit.gradeScaleId) ? courseUnit.gradeScaleId : null
  }
}

module.exports = { currentVersion, toCourseFields }
