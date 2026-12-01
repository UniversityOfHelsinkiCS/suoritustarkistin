import GraderCandidates, {
  candidateUsers,
  graderOptions as toGraderOptions,
  selectedGraderOptions,
  selectGraderOptions,
  useGraderCandidates
} from '@client/components/CoursesPage/GraderCandidates'
import Help from '@client/components/CoursesPage/Help'
import { useSisuCourse } from '@client/components/CoursesPage/sisuCourse'
import { addCourseAction } from '@client/utils/redux/coursesReducer'
import CheckIcon from '@mui/icons-material/Check'
import CloseIcon from '@mui/icons-material/Close'
import RefreshIcon from '@mui/icons-material/Refresh'
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  InputAdornment,
  Stack,
  TextField
} from '@mui/material'
import { gradeScales } from '@shared/common'
import { isValidCourse, isValidCourseCode, isValidCreditAmount, isValidLanguage } from '@shared/validators'
import { useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'

export const RESPONSIBLES_ONLY = 'Add graders from the responsible persons fetched from Sisu'

export const validityAdornment = (valid) => ({
  endAdornment: (
    <InputAdornment position="end">
      {valid ? <CheckIcon fontSize="small" color="success" /> : <CloseIcon fontSize="small" color="error" />}
    </InputAdornment>
  )
})

export default ({ close }) => {
  const dispatch = useDispatch()
  const graders = useSelector((state) => state.graders.data)
  const isAdmin = useSelector((state) => state.user.data.isAdmin)
  // KOPA users create KOPA courses only
  const [data, setData] = useState({ graders: [], newGraders: [], useAsExtra: false, isKopa: !isAdmin })
  const { candidates, error, courseCode: fetchedCode, fetchCandidates } = useGraderCandidates()
  const sisu = useSisuCourse(setData)
  const sisuRange = sisu.courseCode === data.courseCode && sisu.course?.minCredits ? sisu.course : null

  const fetchFromSisu = () => {
    sisu.fetchCourse(data.courseCode)
    fetchCandidates(data.courseCode)
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    dispatch(addCourseAction(data))
    close()
  }

  // KOPA users add graders only from the fetched responsible persons
  const graderOptions = toGraderOptions(isAdmin ? graders : [], candidateUsers(candidates), data.newGraders)

  return (
    <Box component="form" sx={{ p: 1 }}>
      <Stack spacing={2}>
        <TextField
          data-cy="add-course-code"
          required
          label="Course code"
          placeholder="TKT00000"
          value={data.courseCode || ''}
          onChange={(e) => setData({ ...data, courseCode: e.target.value })}
          slotProps={{ input: validityAdornment(isValidCourseCode(data.courseCode)) }}
        />
        <Box>
          <Button
            data-cy="fetch-from-sisu"
            variant="outlined"
            startIcon={<RefreshIcon />}
            disabled={!isValidCourseCode(data.courseCode)}
            onClick={fetchFromSisu}
          >
            Fetch from Sisu
          </Button>
        </Box>
        {sisu.error ? <Alert severity="warning">{sisu.error}</Alert> : null}
        <TextField
          data-cy="add-course-name"
          required
          label="Course name"
          placeholder="Basics of creating a course"
          value={data.name || ''}
          onChange={(e) => setData({ ...data, name: e.target.value })}
          slotProps={{ input: validityAdornment(Boolean(data.name)) }}
        />
        <TextField
          data-cy="add-course-language"
          required
          label="Language"
          placeholder="fi"
          value={data.language || ''}
          onChange={(e) => setData({ ...data, language: e.target.value })}
          slotProps={{ input: validityAdornment(isValidLanguage(data.language)) }}
        />
        <TextField
          data-cy="add-course-credits"
          required
          label="Credit amount"
          placeholder="5,0"
          value={data.credits || ''}
          onChange={(e) => setData({ ...data, credits: e.target.value })}
          helperText={sisuRange ? `${sisuRange.minCredits}–${sisuRange.maxCredits} op in Sisu` : undefined}
          slotProps={{ input: validityAdornment(isValidCreditAmount(data.credits)) }}
        />
        <Autocomplete
          data-cy="add-course-grade-scale"
          options={gradeScales}
          getOptionLabel={(option) => option.text}
          isOptionEqualToValue={(option, value) => option.value === value.value}
          value={gradeScales.find((g) => g.value === data.gradeScale) || null}
          onChange={(e, option) => setData({ ...data, gradeScale: option ? option.value : undefined })}
          renderOption={(props, option) => (
            <li {...props} key={option.key} data-cy={`grade-scale-option-${option.value}`}>
              {option.text}
            </li>
          )}
          renderInput={(params) => <TextField {...params} label="Grade scale" />}
        />
        <Autocomplete
          multiple
          data-cy="add-course-grader"
          options={graderOptions}
          getOptionLabel={(option) => option.text}
          isOptionEqualToValue={(option, value) => option.value === value.value}
          value={selectedGraderOptions(graderOptions, data)}
          onChange={(e, options) => setData(selectGraderOptions(data, options))}
          renderOption={(props, option) => (
            <li {...props} key={option.key} data-cy={`grader-option-${option.text}`}>
              {option.text}
            </li>
          )}
          renderInput={(params) => (
            <TextField {...params} label="Grader" helperText={isAdmin ? undefined : RESPONSIBLES_ONLY} />
          )}
        />
        <GraderCandidates
          candidates={candidates}
          error={error}
          data={data}
          setData={setData}
          courseCode={fetchedCode}
        />
        {isAdmin ? (
          <FormControlLabel
            control={
              <Checkbox
                data-cy="check-is-kopa-course"
                checked={Boolean(data.isKopa)}
                onChange={(e) =>
                  setData({
                    ...data,
                    isKopa: e.target.checked,
                    // The range only means something on a KOPA course
                    ...(e.target.checked ? {} : { minCredits: null, maxCredits: null })
                  })
                }
              />
            }
            label={
              <>
                KOPA course
                <Help text="All KOPA users can report this course, also as erilliskirjaus, and choose any of its graders" />
              </>
            }
          />
        ) : null}
        {data.isKopa ? (
          <Stack direction="row" spacing={2}>
            <TextField
              data-cy="course-min-credits"
              label="Min credits"
              placeholder="1,0"
              value={data.minCredits || ''}
              onChange={(e) => setData({ ...data, minCredits: e.target.value })}
              helperText="Leave both empty for no range"
              slotProps={{ input: validityAdornment(!data.minCredits || isValidCreditAmount(data.minCredits)) }}
            />
            <TextField
              data-cy="course-max-credits"
              label="Max credits"
              placeholder="10,0"
              value={data.maxCredits || ''}
              onChange={(e) => setData({ ...data, maxCredits: e.target.value })}
              helperText="The credit amount above must fit in the range"
              slotProps={{ input: validityAdornment(!data.maxCredits || isValidCreditAmount(data.maxCredits)) }}
            />
          </Stack>
        ) : null}
        {isAdmin ? (
          <>
            <FormControlLabel
              control={
                <Checkbox
                  checked={Boolean(data.useAsExtra)}
                  onChange={(e) => setData({ ...data, useAsExtra: e.target.checked })}
                />
              }
              label={
                <>
                  Use as erilliskirjaus
                  <Help text='Select this only if course is used as "erilliskirjaus" together with bachelors thesis' />
                </>
              }
            />
            <FormControlLabel
              control={
                <Checkbox
                  checked={Boolean(data.isNewMooc)}
                  onChange={(e) => setData({ ...data, isNewMooc: e.target.checked })}
                />
              }
              label={
                <>
                  Use new mooc platform
                  <Help text="Select if course is a mooc course running on courses.mooc.fi" />
                </>
              }
            />
          </>
        ) : null}
        <Stack direction="row" spacing={2}>
          <Button variant="contained" color="error" onClick={() => close()}>
            Cancel
          </Button>
          <Button
            data-cy="add-course-confirm"
            variant="contained"
            color="success"
            disabled={!isValidCourse(data)}
            onClick={handleSubmit}
          >
            Add Course
          </Button>
        </Stack>
      </Stack>
    </Box>
  )
}
