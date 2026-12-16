import { errorText } from '@client/components/CoursesPage/sisuCourse'
import { callApi } from '@client/utils/apiConnection'
import { Alert, Autocomplete, Box, Stack, TextField, Typography } from '@mui/material'
import { PERSON_SEARCH_MIN_LENGTH } from '@shared/common'
import * as _ from 'lodash'
import { useEffect, useMemo, useRef, useState } from 'react'

const FROM_SISU = 'Responsible persons in Sisu'
const OTHERS = 'Other graders'
const FOUND = 'Others in Sisu'

const SEARCH_DELAY = 300

// A new Suotar user needs both, the server refuses either missing
const cannotBeAdded = ({ employeeId, uid }) => {
  if (!employeeId) return 'No employee number in Sisu, cannot be added'
  if (!uid) return 'No username in Sisu, cannot be added'
  return null
}

// Tells apart people with the same name
const contact = ({ uid, email }) => [uid, email].filter(Boolean).join(' · ')

const candidateOption = (candidate, group) => {
  const { personId, userId, employeeId, uid, name, email, roles } = candidate
  const option = { text: name, group, details: [roles.join(', '), contact(candidate)] }
  if (userId) return { ...option, key: userId, value: userId }
  const reason = cannotBeAdded(candidate)
  if (reason) return { ...option, key: personId, value: personId, details: [reason], disabled: true }
  return {
    ...option,
    key: `new-${employeeId}`,
    value: `new-${employeeId}`,
    newGrader: { employeeId, uid, name, email }
  }
}

const userOption = (user) => ({
  key: user.id,
  value: user.id,
  text: user.name,
  group: OTHERS,
  details: [contact(user)]
})

const newGraderOption = (newGrader) => ({
  key: `new-${newGrader.employeeId}`,
  value: `new-${newGrader.employeeId}`,
  text: newGrader.name,
  group: OTHERS,
  details: [contact(newGrader)],
  newGrader
})

const statusOption = (text) => ({ key: 'search-status', value: 'search-status', text, group: FOUND, disabled: true })

/**
 * Responsible persons fetched from Sisu first, in their role order, then `users`: graders to
 * pick from and those already grading, then those found by the search. Users without the grader
 * role and people picked from an earlier search must be options too, or the picker drops them
 * on change.
 */
const graderOptions = ({ users, candidates = [], newGraders, picked, found, status }) => {
  const fromSisu = candidates.map((candidate) => candidateOption(candidate, FROM_SISU))
  const shown = new Set(fromSisu.map(({ value }) => value))
  const foundOptions = found
    .map((candidate) => candidateOption(candidate, FOUND))
    .filter(({ value }) => !shown.has(value))
  foundOptions.forEach(({ value }) => shown.add(value))
  const others = _.uniqBy([...picked, ...users.map(userOption), ...newGraders.map(newGraderOption)], 'value').filter(
    ({ value }) => !shown.has(value)
  )
  return [...fromSisu, ..._.sortBy(others, 'text'), ...foundOptions, ...(status ? [statusOption(status)] : [])]
}

const fold = (text) =>
  text
    .toLowerCase()
    .replace(/[åä]/g, 'a')
    .replace(/ö/g, 'o')

// The search results already match what was typed, on fields the options do not show
const filterOptions = (options, { inputValue }) => {
  const words = fold(inputValue).split(/\s+/).filter(Boolean)
  return options.filter(
    (option) =>
      option.group === FOUND || words.every((word) => fold([option.text, ...option.details].join(' ')).includes(word))
  )
}

const selectedOptions = (options, { graders, newGraders }) =>
  options.filter((option) =>
    option.newGrader
      ? newGraders.some(({ employeeId }) => employeeId === option.newGrader.employeeId)
      : graders.includes(option.value)
  )

// The Autocomplete clears what is typed whenever it gets a new value array
const useStableSelection = (selected) => {
  const kept = useRef(selected)
  const values = (options) => options.map(({ value }) => value)
  if (!_.isEqual(values(kept.current), values(selected))) kept.current = selected
  return kept.current
}

const selectOptions = (data, options) => ({
  ...data,
  graders: options.filter(({ newGrader }) => !newGrader).map(({ value }) => value),
  newGraders: options.filter(({ newGrader }) => newGrader).map(({ newGrader }) => newGrader)
})

export const useGraderCandidates = () => {
  const [fetched, setFetched] = useState({})

  // The previous list stays until the new one arrives, or picked graders would vanish meanwhile
  const fetchCandidates = async (courseCode) => {
    setFetched((current) => ({ ...current, pending: true, error: undefined }))
    try {
      const { data: candidates } = await callApi(`/courses/${encodeURIComponent(courseCode)}/responsibles`)
      setFetched({ courseCode, candidates })
    } catch (e) {
      setFetched({ courseCode, error: errorText(e) })
    }
  }

  return { ...fetched, fetchCandidates }
}

// Answers to anything but the latest search are dropped
const useSisuSearch = () => {
  const [searched, setSearched] = useState({})
  const latest = useRef('')

  const run = useMemo(
    () =>
      _.debounce(async (search) => {
        try {
          const { data } = await callApi(`/persons?search=${encodeURIComponent(search)}`)
          if (latest.current === search) setSearched({ search, results: data })
        } catch (e) {
          if (latest.current === search) setSearched({ search, error: errorText(e) })
        }
      }, SEARCH_DELAY),
    []
  )
  useEffect(() => () => run.cancel(), [run])

  const searchFor = (search) => {
    if (search === latest.current) return
    latest.current = search
    if (search.length < PERSON_SEARCH_MIN_LENGTH) {
      run.cancel()
      setSearched({})
      return
    }
    setSearched({ search, pending: true })
    run(search)
  }

  return { ...searched, searchFor }
}

const searchStatus = (searched, search) => {
  if (search.length < PERSON_SEARCH_MIN_LENGTH)
    return `Type at least ${PERSON_SEARCH_MIN_LENGTH} characters to search by name, username or email`
  if (searched.search !== search || searched.pending) return 'Searching Sisu…'
  if (searched.error) return `Searching Sisu failed: ${searched.error}`
  if (!searched.results.length) return 'No one in Sisu matches'
  return null
}

const PICK_GRADERS = 'Choose who grades this course in Suotar'

const fetchedText = ({ pending, candidates, courseCode }, needsPick) => {
  if (pending) return 'Fetching responsible persons from Sisu…'
  if (!candidates) return null
  const found = candidates.length
    ? `${candidates.length} responsible persons found in Sisu`
    : `No responsible persons found in Sisu for ${courseCode}`
  return needsPick ? `${found}. ${PICK_GRADERS}` : found
}

// Kept on hover; while typing in the field the usual focus colour takes over
const highlight = {
  '& .MuiOutlinedInput-root:not(.Mui-focused) .MuiOutlinedInput-notchedOutline': {
    borderColor: 'warning.main',
    borderWidth: 2
  },
  '& .MuiInputLabel-root:not(.Mui-focused), & .MuiFormHelperText-root': { color: 'warning.dark' }
}

export default ({ dataCy, label, required, users, fetched, data, setData, disabled }) => {
  const [input, setInput] = useState('')
  const [picked, setPicked] = useState([])
  const searched = useSisuSearch()
  const search = input.trim()
  const options = graderOptions({
    users,
    candidates: fetched.candidates,
    newGraders: data.newGraders,
    picked,
    found: searched.search === search && searched.results ? searched.results : [],
    status: searchStatus(searched, search)
  })
  const value = useStableSelection(selectedOptions(options, data))
  // Sisu cannot say who grades in Suotar, so after a fetch an empty picker asks for a choice
  const needsPick = Boolean(fetched.candidates && !fetched.pending && !data.graders.length && !data.newGraders.length)

  const handleChange = (_event, selected) => {
    const fromSearch = selected.filter(({ group }) => group === FOUND).map((option) => ({ ...option, group: OTHERS }))
    setPicked((current) => _.uniqBy([...fromSearch, ...current], 'value'))
    setData(selectOptions(data, selected))
  }

  return (
    <Stack spacing={1}>
      <Autocomplete
        multiple
        disableCloseOnSelect
        disabled={disabled || fetched.pending}
        data-cy={dataCy}
        data-needs-pick={needsPick || undefined}
        options={options}
        filterOptions={filterOptions}
        groupBy={(option) => option.group}
        getOptionLabel={(option) => option.text}
        // Names repeat, so React keys come from the ids
        getOptionKey={(option) => option.key}
        getOptionDisabled={(option) => Boolean(option.disabled)}
        isOptionEqualToValue={(option, value) => option.value === value.value}
        value={value}
        onChange={handleChange}
        inputValue={input}
        onInputChange={(_event, value) => {
          setInput(value)
          searched.searchFor(value.trim())
        }}
        renderOption={({ key, ...props }, option) => (
          <li key={key} {...props} data-cy={`grader-option-${option.text}`}>
            <Box>
              <Typography variant="body2">{option.text}</Typography>
              {(option.details || []).filter(Boolean).map((detail) => (
                <Typography key={detail} variant="caption" color="text.secondary" component="div">
                  {detail}
                </Typography>
              ))}
            </Box>
          </li>
        )}
        renderInput={(params) => (
          <TextField
            {...params}
            label={label}
            required={required}
            placeholder="Name, username or email"
            helperText={fetchedText(fetched, needsPick)}
            sx={needsPick ? highlight : undefined}
          />
        )}
      />
      {fetched.error ? <Alert severity="error">Fetching the graders failed: {fetched.error}</Alert> : null}
    </Stack>
  )
}
