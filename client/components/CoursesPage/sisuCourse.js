import { callApi } from '@client/utils/apiConnection'
import { useState } from 'react'

const FIELDS = ['name', 'language', 'credits', 'gradeScale']

// The fetched fields become exactly what Sisu has, blank where it has nothing. The range only fits a KOPA course.
export const fillFromSisu = (data, course) => ({
  ...data,
  ...Object.fromEntries(FIELDS.map((key) => [key, course[key] || undefined])),
  minCredits: (data.isKopa && course.minCredits) || null,
  maxCredits: (data.isKopa && course.maxCredits) || null
})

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
