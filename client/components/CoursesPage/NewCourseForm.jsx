import AcceptorFacultyField from '@client/components/CoursesPage/AcceptorFacultyField'
import GraderPicker, { useGraderCandidates } from '@client/components/CoursesPage/GraderPicker'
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
import { isValidCourse, isValidCreditAmount, isValidLanguage } from '@shared/validators'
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
  const { fetchCandidates, ...fetchedGraders } = useGraderCandidates()
  const sisu = useSisuCourse(setData)
  const sisuRange = sisu.courseCode === data.courseCode && sisu.course?.minCredits ? sisu.course : null
  // Fields the fetch may fill stay locked until it answers, so nothing typed meanwhile gets mixed in
  const fetching = Boolean(sisu.pending || fetchedGraders.pending)

  // Graders picked so far belonged to the previous fetch
  const fetchFromSisu = () => {
    setData((current) => ({ ...current, graders: [], newGraders: [] }))
    sisu.fetchCourse(data.courseCode)
    fetchCandidates(data.courseCode)
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    dispatch(addCourseAction(data))
    close()
  }

  return (
    <Box component="form" sx={{ p: 1 }}>
      <Stack spacing={2}>
        <TextField
          data-cy="add-course-code"
          required
          disabled={fetching}
          label="Course code"
          placeholder="TKT00000"
          value={data.courseCode || ''}
          onChange={(e) => setData({ ...data, courseCode: e.target.value.trim() })}
          slotProps={{ input: validityAdornment(Boolean(data.courseCode)) }}
        />
        <Box>
          <Button
            data-cy="fetch-from-sisu"
            variant="outlined"
            startIcon={<RefreshIcon />}
            loading={fetching}
            loadingPosition="start"
            disabled={!data.courseCode}
            onClick={fetchFromSisu}
          >
            {fetching ? 'Fetching…' : 'Fetch from Sisu'}
          </Button>
        </Box>
        {sisu.error ? <Alert severity="warning">{sisu.error}</Alert> : null}
        <TextField
          data-cy="add-course-name"
          required
          disabled={fetching}
          label="Course name"
          placeholder="Basics of creating a course"
          value={data.name || ''}
          onChange={(e) => setData({ ...data, name: e.target.value })}
          slotProps={{ input: validityAdornment(Boolean(data.name)) }}
        />
        <TextField
          data-cy="add-course-language"
          required
          disabled={fetching}
          label="Language"
          placeholder="fi"
          value={data.language || ''}
          onChange={(e) => setData({ ...data, language: e.target.value })}
          slotProps={{ input: validityAdornment(isValidLanguage(data.language)) }}
        />
        <TextField
          data-cy="add-course-credits"
          required
          disabled={fetching}
          label="Credit amount"
          placeholder="5,0"
          value={data.credits || ''}
          onChange={(e) => setData({ ...data, credits: e.target.value })}
          helperText={sisuRange ? `${sisuRange.minCredits}–${sisuRange.maxCredits} op in Sisu` : undefined}
          slotProps={{ input: validityAdornment(isValidCreditAmount(data.credits)) }}
        />
        <Autocomplete
          data-cy="add-course-grade-scale"
          disabled={fetching}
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
        <GraderPicker
          dataCy="add-course-grader"
          label="Grader"
          // KOPA users add graders only from the fetched responsible persons
          users={isAdmin ? graders : []}
          fetched={fetchedGraders}
          disabled={fetching}
          data={data}
          setData={setData}
          helperText={isAdmin ? undefined : RESPONSIBLES_ONLY}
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
                    // The range and the acceptor only mean something on a KOPA course
                    ...(e.target.checked ? {} : { minCredits: null, maxCredits: null, acceptorFaculty: null })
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
              disabled={fetching}
              label="Min credits"
              placeholder="1,0"
              value={data.minCredits || ''}
              onChange={(e) => setData({ ...data, minCredits: e.target.value })}
              helperText="Leave both empty for no range"
              slotProps={{ input: validityAdornment(!data.minCredits || isValidCreditAmount(data.minCredits)) }}
            />
            <TextField
              data-cy="course-max-credits"
              disabled={fetching}
              label="Max credits"
              placeholder="10,0"
              value={data.maxCredits || ''}
              onChange={(e) => setData({ ...data, maxCredits: e.target.value })}
              helperText="The credit amount above must fit in the range"
              slotProps={{ input: validityAdornment(!data.maxCredits || isValidCreditAmount(data.maxCredits)) }}
            />
          </Stack>
        ) : null}
        {data.isKopa ? <AcceptorFacultyField data={data} setData={setData} /> : null}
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
                  <Help text='Select this only if the course is reported as "erilliskirjaus"' />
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
            disabled={!isValidCourse(data) || fetching}
            onClick={handleSubmit}
          >
            Add Course
          </Button>
        </Stack>
      </Stack>
    </Box>
  )
}
