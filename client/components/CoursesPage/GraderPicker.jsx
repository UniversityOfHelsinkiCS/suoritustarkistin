import { callApi } from '@client/utils/apiConnection'
import { Alert, Autocomplete, Box, Stack, TextField, Typography } from '@mui/material'
import * as _ from 'lodash'
import { useState } from 'react'

const FROM_SISU = 'Responsible persons in Sisu'
const OTHERS = 'Other graders'

const candidateOption = (candidate) => {
  const { personId, userId, employeeId, uid, name, email, roles } = candidate
  const option = { text: name, group: FROM_SISU, detail: roles.join(', ') }
  if (userId) return { ...option, key: userId, value: userId }
  if (!employeeId) {
    return {
      ...option,
      key: personId,
      value: personId,
      detail: 'No employee number in Sisu, cannot be added',
      disabled: true
    }
  }
  return {
    ...option,
    key: `new-${employeeId}`,
    value: `new-${employeeId}`,
    newGrader: { employeeId, uid, name, email }
  }
}

const newGraderOption = (newGrader) => ({
  key: `new-${newGrader.employeeId}`,
  value: `new-${newGrader.employeeId}`,
  text: newGrader.name,
  group: OTHERS,
  newGrader
})

/**
 * Responsible persons fetched from Sisu first, in their role order, then `users`: graders to
 * pick from and those already grading. Users without the grader role must be options too, or
 * the picker drops them on change.
 */
const graderOptions = (users, candidates = [], newGraders = []) => {
  const fromSisu = candidates.map(candidateOption)
  const inSisu = new Set(fromSisu.map(({ value }) => value))
  const others = [
    ..._.uniqBy(users, 'id').map((user) => ({ key: user.id, value: user.id, text: user.name, group: OTHERS })),
    ...newGraders.map(newGraderOption)
  ].filter(({ value }) => !inSisu.has(value))
  return [...fromSisu, ..._.sortBy(others, 'text')]
}

const selectedOptions = (options, { graders, newGraders }) =>
  options.filter((option) =>
    option.newGrader
      ? newGraders.some(({ employeeId }) => employeeId === option.newGrader.employeeId)
      : graders.includes(option.value)
  )

const selectOptions = (data, options) => ({
  ...data,
  graders: options.filter(({ newGrader }) => !newGrader).map(({ value }) => value),
  newGraders: options.filter(({ newGrader }) => newGrader).map(({ newGrader }) => newGrader)
})

export const useGraderCandidates = () => {
  const [fetched, setFetched] = useState({})

  const fetchCandidates = async (courseCode) => {
    try {
      const { data: candidates } = await callApi(`/courses/${encodeURIComponent(courseCode)}/responsibles`)
      setFetched({ courseCode, candidates })
    } catch (e) {
      setFetched({ courseCode, error: String(e.response?.data?.error ?? e.response?.data ?? e.message) })
    }
  }

  return { ...fetched, fetchCandidates }
}

const fetchedText = ({ candidates, courseCode }) => {
  if (!candidates) return null
  if (!candidates.length) return `No responsible persons found in Sisu for ${courseCode}`
  return `${candidates.length} responsible persons found in Sisu`
}

export default ({ dataCy, label, required, helperText, users, fetched, data, setData }) => {
  const options = graderOptions(users, fetched.candidates, data.newGraders)

  return (
    <Stack spacing={1}>
      <Autocomplete
        multiple
        disableCloseOnSelect
        data-cy={dataCy}
        options={options}
        groupBy={fetched.candidates?.length ? (option) => option.group : undefined}
        getOptionLabel={(option) => option.text}
        // Names repeat, so React keys come from the ids
        getOptionKey={(option) => option.key}
        getOptionDisabled={(option) => Boolean(option.disabled)}
        isOptionEqualToValue={(option, value) => option.value === value.value}
        value={selectedOptions(options, data)}
        onChange={(e, picked) => setData(selectOptions(data, picked))}
        renderOption={({ key, ...props }, option) => (
          <li key={key} {...props} data-cy={`grader-option-${option.text}`}>
            <Box>
              <Typography variant="body2">{option.text}</Typography>
              {option.detail ? (
                <Typography variant="caption" color="text.secondary">
                  {option.detail}
                </Typography>
              ) : null}
            </Box>
          </li>
        )}
        renderInput={(params) => (
          <TextField {...params} label={label} required={required} helperText={fetchedText(fetched) || helperText} />
        )}
      />
      {fetched.error ? <Alert severity="error">Fetching the graders failed: {fetched.error}</Alert> : null}
    </Stack>
  )
}
