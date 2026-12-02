import { callApi } from '@client/utils/apiConnection'
import { useState } from 'react'

const FIELDS = ['name', 'language', 'credits', 'gradeScale']

// Sisu's values replace what is on the form; what Sisu does not have stays. The range only fits a KOPA course.
export const fillFromSisu = (data, course) => {
  const fetched = Object.fromEntries(FIELDS.filter((key) => course[key]).map((key) => [key, course[key]]))
  const range =
    data.isKopa && course.minCredits && course.maxCredits
      ? { minCredits: course.minCredits, maxCredits: course.maxCredits }
      : {}
  return { ...data, ...fetched, ...range }
}

// The server's last-resort handler answers with the error's toString()
export const errorText = (e) =>
  String(e.response?.data?.error ?? e.response?.data ?? e.message).replace(/^(Error: )+/, '')

export const useSisuCourse = (setData) => {
  const [fetched, setFetched] = useState({})

  const fetchCourse = async (courseCode) => {
    setFetched((current) => ({ ...current, pending: true, error: undefined }))
    try {
      const { data: course } = await callApi(`/courses/${encodeURIComponent(courseCode)}/sisu`)
      setFetched({ courseCode, course })
      setData((current) => fillFromSisu(current, course))
    } catch (e) {
      const notFound = e.response?.status === 404
      setFetched({
        courseCode,
        error: notFound ? errorText(e) : `Fetching the course from Sisu failed: ${errorText(e)}`
      })
    }
  }

  return { ...fetched, fetchCourse }
}
