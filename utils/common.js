/**
 * Insert application wide common items here
 */
import moment from 'moment'

export const inProduction = process.env.NODE_ENV === 'production'
export const inDevelopment = process.env.NODE_ENV === 'development'
export const inTest = process.env.NODE_ENV === 'test'

export const gradeScales = [
  {
    key: 'sis-0-5',
    value: 'sis-0-5',
    text: 'sis-0-5'
  },
  {
    key: 'sis-hyl-hyv',
    value: 'sis-hyl-hyv',
    text: 'sis-hyl-hyv'
  }
]

// A KOPA course can name one of these in Sisu as the acceptor of its erilliskirjaus, in place of
// the grader. Sisu takes only a person as the acceptor, so each faculty has a pseudo-person there.
export const FACULTIES = [
  {
    code: 'H10',
    personId: 'hy-hlo-org-1000000580',
    name: { fi: 'Teologinen tiedekunta', sv: 'Teologiska fakulteten', en: 'Faculty of Theology' }
  },
  {
    code: 'H20',
    personId: 'hy-hlo-org-1000000821',
    name: { fi: 'Oikeustieteellinen tiedekunta', sv: 'Juridiska fakulteten', en: 'Faculty of Law' }
  },
  {
    code: 'H30',
    personId: 'hy-hlo-org-1000000836',
    name: { fi: 'Lääketieteellinen tiedekunta', sv: 'Medicinska fakulteten', en: 'Faculty of Medicine' }
  },
  {
    code: 'H40',
    personId: 'hy-hlo-org-1000000842',
    name: { fi: 'Humanistinen tiedekunta', sv: 'Humanistiska fakulteten', en: 'Faculty of Humanities' }
  },
  {
    code: 'H50',
    personId: 'hy-hlo-org-1000000911',
    name: {
      fi: 'Matemaattis-luonnontieteellinen tiedekunta',
      sv: 'Matematisk-naturvetenskapliga fakulteten',
      en: 'Faculty of Science'
    }
  },
  {
    code: 'H55',
    personId: 'hy-hlo-org-41547372',
    name: { fi: 'Farmasian tiedekunta', sv: 'Farmaceutiska fakulteten', en: 'Faculty of Pharmacy' }
  },
  {
    code: 'H57',
    personId: 'hy-hlo-org-46074265',
    name: {
      fi: 'Bio- ja ympäristötieteellinen tiedekunta',
      sv: 'Bio- och miljövetenskapliga fakulteten',
      en: 'Faculty of Biological and Environmental Sciences'
    }
  },
  {
    code: 'H60',
    personId: 'hy-hlo-org-1000000939',
    name: { fi: 'Kasvatustieteellinen tiedekunta', sv: 'Pedagogiska fakulteten', en: 'Faculty of Educational Sciences' }
  },
  {
    code: 'H70',
    personId: 'hy-hlo-org-1000000940',
    name: { fi: 'Valtiotieteellinen tiedekunta', sv: 'Statsvetenskapliga fakulteten', en: 'Faculty of Social Sciences' }
  },
  {
    code: 'H80',
    personId: 'hy-hlo-org-1000000941',
    name: {
      fi: 'Maatalous-metsätieteellinen tiedekunta',
      sv: 'Agrikultur-forstvetenskapliga fakulteten',
      en: 'Faculty of Agriculture and Forestry'
    }
  },
  {
    code: 'H90',
    personId: 'hy-hlo-org-1001813360',
    name: {
      fi: 'Eläinlääketieteellinen tiedekunta',
      sv: 'Veterinärmedicinska fakulteten',
      en: 'Faculty of Veterinary Medicine'
    }
  }
]

export const facultyByCode = (code) => FACULTIES.find((faculty) => faculty.code === code)

export const moocLanguageMap = {
  fi_FI: 'fi',
  en_US: 'en',
  en_GB: 'en',
  sv_SE: 'sv',
  'fi-FI': 'fi',
  'en-US': 'en',
  'en-GB': 'en',
  'sv-SE': 'sv'
}

export const NEW_EOAI_CODE = 'TKT21018'
export const EOAI_CODES = ['AYTKT21018', 'AYTKT21018fi', 'AYTKT21018sv']
export const ALL_EOAI_CODES = ['TKT21018', 'AYTKT21018', 'AYTKT21018fi', 'AYTKT21018sv']

export const EOAI_NAMEMAP = {
  en: {
    name: 'The Elements of AI',
    code: 'AYTKT21018'
  },
  fi: {
    name: 'Elements of AI: Tekoälyn perusteet',
    code: 'AYTKT21018fi'
  },
  sv: {
    name: 'Elements of AI: Grunderna i artificiell intelligens',
    code: 'AYTKT21018sv'
  }
}

export const NEW_BAI_INTERMEDIATE_CODE = 'TKT210281'
export const NEW_BAI_ADVANCED_CODE = 'TKT210282'

export const OLD_BAI_CODE = 'AYTKT21028en'
export const OLD_BAI_INTERMEDIATE_CODE = 'AYTKT210281en'
export const OLD_BAI_ADVANCED_CODE = 'AYTKT210282en'

export const getBatchId = (courseCode) => `${courseCode}-${moment().tz('Europe/Helsinki').format('DD.MM.YY-HHmmss')}`

// KOPA courses can always be reported as erilliskirjaus, even without useAsExtra.
export const canBeUsedAsExtra = (course) => Boolean(course.useAsExtra || course.isKopa)

// Who may open the reporting views: graders, admins and KOPA users.
export const canReport = (user) => Boolean(user && (user.isGrader || user.isAdmin || user.isKopa))

// What importer accepts as a search for persons in Sisu
export const PERSON_SEARCH_MIN_LENGTH = 3
export const PERSON_SEARCH_MAX_LENGTH = 100

/**
 * Mooc completion dates:
 * 1. Automatically generated completions (eg. Elements and CSB, useManualCompletionDate = false)
 *    1.1. Mooc takes the moment the student clicks the registration button in the completion_registration_attempt_date.
 *    This is the primary attainment date, which is in Sisu and also shows in Mooc.
 *    1.2. If completion_registration_attempt_date cannot be found, the completion_date -field is used.
 *    It contains the date the completion-object was made to the Mooc-system.
 *    1.3. If neither can be found, today is used.
 *
 * 2. Manually generated completions (courses with an exam, such as Ohpe and Ohja, useManualCompletionDate = true)
 *    1.1. By default, one should use the manual completion date that the teacher has assigned for these completions.
 *    It can be found in the completion_date -field.
 *    1.2. If it cannot be found, today is used.
 *
 * !! If the chosen date is NOT within the studyright it is attached to, it will be adjusted to be within
 * the studyright automatically when entries are processed. !!
 * * */

export const getMoocAttainmentDate = ({
  registrationAttemptDate,
  completionDate,
  today,
  useManualCompletionDate = false
}) => {
  if (useManualCompletionDate && completionDate) return completionDate
  if (!useManualCompletionDate && registrationAttemptDate) return registrationAttemptDate
  if (completionDate) return completionDate
  return today
}

export const testCourses = [
  {
    name: 'Ohjelmoinnin perusteet',
    courseCode: 'TKT10002',
    language: 'fi',
    gradeScale: 'sis-0-5'
  },
  {
    name: 'Ohjelmoinnin jatkokurssi',
    courseCode: 'TKT10003',
    language: 'fi',
    gradeScale: 'sis-0-5'
  },
  {
    name: 'Elements of AI',
    courseCode: 'TKT21018',
    language: 'en',
    gradeScale: 'sis-hyl-hyv'
  },
  {
    name: 'Tietokoneen toiminta',
    courseCode: 'TKT10005',
    language: 'fi',
    gradeScale: 'sis-0-5'
  },
  {
    name: 'Full stack -websovelluskehitys: GraphQL',
    courseCode: 'CSM14113',
    language: 'fi',
    gradeScale: 'sis-hyl-hyv'
  },
  {
    name: 'Tietorakenteet ja algoritmit II',
    courseCode: 'TKT200012',
    language: 'fi',
    gradeScale: 'sis-0-5'
  },
  {
    name: 'Tietorakenteet ja algoritmit I',
    courseCode: 'TKT200011',
    language: 'fi',
    gradeScale: 'sis-0-5'
  },
  {
    name: 'Avoin yo: Tietokoneen toiminnan perusteet',
    courseCode: 'AYTKT100051',
    language: 'fi',
    gradeScale: 'sis-hyl-hyv'
  },
  {
    name: 'Versionhallinta',
    courseCode: 'TKT21015',
    language: 'fi',
    gradeScale: 'sis-hyl-hyv',
    credits: '1',
    useAsExtra: true
  }
]

/**
 * The students the fake importer (e2e-importer/data.json) knows, and what each can be used
 * for. Shown in the dev-only test students panel; keep in step with the fixture.
 */
export const DEV_STUDENTS = [
  {
    studentNumber: '014979622',
    name: 'Alpo Petras',
    uses: [
      'Normal report on TKT10002 Ohjelmoinnin perusteet (1–10 op) goes all the way to Sisu; date e.g. 30.12.2020',
      'Erilliskirjaus on any course',
      'Normal report on other courses: missing enrolment'
    ]
  },
  {
    studentNumber: '015448314',
    name: 'Tuula Andersson-Testi',
    uses: ['Erilliskirjaus on any course; date 2022 or later', 'Normal report on any course: missing enrolment']
  }
]

/**
 * The users of the local dev stack: the fake Shibboleth menu logs in as them and the dev
 * seed (/api/seed/dev) creates them, so each one arrives with the role it is named for.
 */
export const DEV_USERS = [
  { employeeId: 'admin', uid: 'admin1', name: 'Aino Admin', role: 'admin', isAdmin: true },
  { employeeId: 'grader', uid: 'grader1', name: 'Gunnar Grader', role: 'grader', isGrader: true },
  {
    employeeId: 'kopagrader',
    uid: 'kopagrader1',
    name: 'Kaisa KOPA-grader',
    role: 'grader of KOPA courses',
    isGrader: true
  },
  { employeeId: 'kopa', uid: 'kopa1', name: 'Kalle KOPA', role: 'KOPA user', isKopa: true },
  { employeeId: 'staff', uid: 'staff1', name: 'Sami Staff', role: 'no permissions' }
]

export const testUsers = [
  {
    name: 'admin',
    employeeId: 1111,
    email: 'admin-user-email@helsinki-cypress-test.com',
    isGrader: false,
    isAdmin: true,
    isKopa: false,
    uid: 'admin'
  },
  {
    name: 'grader',
    employeeId: 9111111,
    email: 'grader-user-email@helsinki-cypress-test.com',
    isGrader: true,
    isAdmin: false,
    isKopa: false,
    uid: 'grader'
  },
  {
    name: 'regular',
    employeeId: 3333,
    email: 'regular-user-email@helsinki-cypress-test.com',
    isGrader: false,
    isAdmin: false,
    isKopa: false,
    uid: 'regular'
  },
  {
    name: 'kopa',
    employeeId: 5555,
    email: 'kopa-user-email@helsinki-cypress-test.com',
    isGrader: false,
    isAdmin: false,
    isKopa: true,
    uid: 'kopa'
  }
]

export const testCompletions = [
  {
    courseCode: testCourses[0].courseCode,
    graderName: testUsers[0].name
  },
  {
    courseCode: testCourses[1].courseCode,
    graderName: testUsers[1].name
  },
  {
    courseCode: testCourses[2].courseCode,
    graderName: testUsers[0].name
  },
  {
    courseCode: testCourses[3].courseCode,
    graderName: testUsers[1].name
  },
  {
    courseCode: testCourses[4].courseCode,
    graderName: testUsers[0].name
  },
  {
    courseCode: testCourses[5].courseCode,
    graderName: testUsers[1].name
  },
  {
    courseCode: testCourses[6].courseCode,
    graderName: testUsers[0].name
  },
  {
    courseCode: testCourses[7].courseCode,
    graderName: testUsers[1].name
  }
]

export const testRawEntries0to5 = [
  {
    studentNumber: '011111111',
    grade: 1
  },
  {
    studentNumber: '022222222',
    grade: 2
  },
  {
    studentNumber: '033333333',
    grade: 3
  },
  {
    studentNumber: '044444444',
    grade: 4
  },
  {
    studentNumber: '055555555',
    grade: 5
  }
]

export const testRawEntriesHylHyv = [
  {
    studentNumber: '011111111',
    grade: 'Hyl.'
  },
  {
    studentNumber: '022222222',
    grade: 'Hyv.'
  },
  {
    studentNumber: '033333333',
    grade: 'Hyl.'
  },
  {
    studentNumber: '044444444',
    grade: 'Hyv.'
  },
  {
    studentNumber: '055555555',
    grade: 'Hyl.'
  }
]
