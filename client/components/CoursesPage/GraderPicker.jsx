import { errorText } from '@client/components/CoursesPage/sisuCourse'
import { callApi } from '@client/utils/apiConnection'
import { Alert, Autocomplete, Box, Stack, TextField, Typography } from '@mui/material'
import * as _ from 'lodash'
import { useState } from 'react'

const FROM_SISU = 'Responsible persons in Sisu'
const OTHERS = 'Other graders'

// A new Suotar user needs both, the server refuses either missing
const cannotBeAdded = ({ employeeId, uid }) => {
  if (!employeeId) return 'No employee number in Sisu, cannot be added'
  if (!uid) return 'No username in Sisu, cannot be added'
  return null
}

const candidateOption = (candidate) => {
  const { personId, userId, employeeId, uid, name, email, roles } = candidate
  const option = { text: name, group: FROM_SISU, detail: roles.join(', ') }
  if (userId) return { ...option, key: userId, value: userId }
  const reason = cannotBeAdded(candidate)
  if (reason) return { ...option, key: personId, value: personId, detail: reason, disabled: true }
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

export default ({ dataCy, label, required, helperText, users, fetched, data, setData, disabled }) => {
  const options = graderOptions(users, fetched.candidates, data.newGraders)
  // Sisu cannot say who grades in Suotar, so after a fetch an empty picker asks for a choice
  const needsPick = Boolean(fetched.candidates && !fetched.pending && !data.graders.length && !data.newGraders.length)

  return (
    <Stack spacing={1}>
      <Autocomplete
        multiple
        disableCloseOnSelect
        disabled={disabled || fetched.pending}
        data-cy={dataCy}
        data-needs-pick={needsPick || undefined}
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
          <TextField
            {...params}
            label={label}
            required={required}
            helperText={fetchedText(fetched, needsPick) || helperText}
            sx={needsPick ? highlight : undefined}
          />
        )}
      />
      {fetched.error ? <Alert severity="error">Fetching the graders failed: {fetched.error}</Alert> : null}
    </Stack>
  )
}
