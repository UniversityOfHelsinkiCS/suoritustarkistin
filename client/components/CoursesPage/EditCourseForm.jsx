import AcceptorFacultyField from '@client/components/CoursesPage/AcceptorFacultyField'
import GraderPicker, { useGraderCandidates } from '@client/components/CoursesPage/GraderPicker'
import Help from '@client/components/CoursesPage/Help'
import { RESPONSIBLES_ONLY, validityAdornment } from '@client/components/CoursesPage/NewCourseForm'
import { editCourseAction } from '@client/utils/redux/coursesReducer'
import RefreshIcon from '@mui/icons-material/Refresh'
import { Autocomplete, Box, Button, Checkbox, FormControlLabel, Stack, TextField } from '@mui/material'
import { gradeScales } from '@shared/common'
import { isValidCourse, isValidCreditAmount, isValidLanguage } from '@shared/validators'
import { useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'

export default ({ course, close }) => {
  const dispatch = useDispatch()
  const allGraders = useSelector((state) => state.graders.data)
  const isAdmin = useSelector((state) => state.user.data.isAdmin)
  const [data, setData] = useState({ ...course, graders: course.graders.map((g) => g.id), newGraders: [] })
  const { fetchCandidates, ...fetchedGraders } = useGraderCandidates()

  if (!allGraders) return null

  const handleSubmit = (event) => {
    event.preventDefault()
    dispatch(editCourseAction(data))
    close()
  }

  return (
    <Box component="form" sx={{ p: 1 }}>
      <Stack spacing={2}>
        <TextField
          required
          data-cy="edit-course-code"
          label="Course code"
          placeholder="TKT00000"
          value={data.courseCode}
          disabled={course.hasEntries}
          helperText={course.hasEntries ? 'Completions have been reported on this course' : undefined}
          onChange={(e) => setData({ ...data, courseCode: e.target.value.trim() })}
          slotProps={{ input: validityAdornment(Boolean(data.courseCode)) }}
        />
        <TextField
          required
          label="Course name"
          placeholder="Basics of creating a course"
          value={data.name}
          onChange={(e) => setData({ ...data, name: e.target.value })}
          slotProps={{ input: validityAdornment(Boolean(data.name)) }}
        />
        <TextField
          required
          label="Language"
          placeholder="fi"
          value={data.language}
          onChange={(e) => setData({ ...data, language: e.target.value })}
          slotProps={{ input: validityAdornment(isValidLanguage(data.language)) }}
        />
        <TextField
          data-cy="edit-course-credits"
          required
          label="Credit amount"
          placeholder="5,0"
          value={data.credits}
          onChange={(e) => setData({ ...data, credits: e.target.value })}
          slotProps={{ input: validityAdornment(isValidCreditAmount(data.credits)) }}
        />
        <Autocomplete
          data-cy="edit-course-grade-scale"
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
          dataCy="edit-course-grader"
          label="Graders"
          required
          // KOPA users add graders only from the fetched responsible persons
          users={isAdmin ? [...allGraders, ...course.graders] : course.graders}
          fetched={fetchedGraders}
          data={data}
          setData={setData}
          helperText={isAdmin ? undefined : RESPONSIBLES_ONLY}
        />
        <Box>
          <Button
            data-cy="fetch-graders"
            variant="outlined"
            startIcon={<RefreshIcon />}
            loading={Boolean(fetchedGraders.pending)}
            loadingPosition="start"
            onClick={() => fetchCandidates(data.courseCode)}
          >
            {fetchedGraders.pending ? 'Fetching…' : 'Fetch course graders'}
          </Button>
        </Box>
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
            data-cy="edit-course-confirm"
            variant="contained"
            color="success"
            disabled={!isValidCourse(data) || Boolean(fetchedGraders.pending)}
            onClick={handleSubmit}
          >
            Save
          </Button>
        </Stack>
      </Stack>
    </Box>
  )
}
