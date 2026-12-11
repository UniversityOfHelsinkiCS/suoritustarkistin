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
        label="Acceptor in Sisu"
        placeholder="The grader"
        helperText="A faculty named here accepts the course's erilliskirjaus in Sisu instead of the grader"
      />
    )}
  />
)
