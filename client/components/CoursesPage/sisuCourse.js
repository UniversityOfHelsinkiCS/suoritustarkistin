import { callApi } from '@client/utils/apiConnection'
import { useState } from 'react'

const FIELDS = ['name', 'language', 'credits', 'gradeScale']

// Never overwrites what the user typed. The range only fits a KOPA course.
export const fillFromSisu = (data, course) => {
  const filled = Object.fromEntries(FIELDS.filter((key) => !data[key] && course[key]).map((key) => [key, course[key]]))
  const range =
    data.isKopa && !data.minCredits && !data.maxCredits && course.minCredits && course.maxCredits
      ? { minCredits: course.minCredits, maxCredits: course.maxCredits }
      : {}
  return { ...data, ...filled, ...range }
}

export const useSisuCourse = (setData) => {
  const [fetched, setFetched] = useState({})

  const fetchCourse = async (courseCode) => {
    try {
      const { data: course } = await callApi(`/courses/${encodeURIComponent(courseCode)}/sisu`)
      setFetched({ courseCode, course })
      setData((current) => fillFromSisu(current, course))
    } catch (e) {
      const reason = e.response?.data?.error ?? e.response?.data ?? e.message
      const notFound = e.response?.status === 404
      setFetched({ courseCode, error: notFound ? reason : `Fetching the course from Sisu failed: ${reason}` })
    }
  }

  return { ...fetched, fetchCourse }
}
