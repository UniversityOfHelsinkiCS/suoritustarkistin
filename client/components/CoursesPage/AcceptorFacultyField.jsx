import { Autocomplete, TextField } from '@mui/material'
import { FACULTIES, facultyByCode } from '@shared/common'

export default ({ data, setData }) => (
  <Autocomplete
    data-cy="course-acceptor-faculty"
    options={FACULTIES}
    getOptionLabel={(faculty) => faculty.name.en}
    isOptionEqualToValue={(option, value) => option.code === value.code}
    value={facultyByCode(data.acceptorFaculty) || null}
    onChange={(e, faculty) => setData({ ...data, acceptorFaculty: faculty ? faculty.code : null })}
    renderInput={(params) => (
      <TextField
        {...params}
        label="Faculty as grader"
        placeholder="None"
        helperText="Can be chosen as the grader of an erilliskirjaus; Sisu then names the faculty as its acceptor"
      />
    )}
  />
)
