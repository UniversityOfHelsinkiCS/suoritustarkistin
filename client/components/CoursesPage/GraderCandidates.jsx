import { callApi } from '@client/utils/apiConnection'
import AddIcon from '@mui/icons-material/Add'
import RemoveIcon from '@mui/icons-material/Remove'
import {
  Alert,
  Box,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tooltip,
  Typography
} from '@mui/material'
import * as _ from 'lodash'
import { useState } from 'react'

// 1% / 100% widths shrink the button column and keep the others from spreading out
const styles = {
  table: { '& th, & td': { whiteSpace: 'nowrap' } },
  button: { width: '1%', px: 0.5 },
  last: { width: '100%' }
}

const cannotBeAdded = ({ employeeId, uid }) => {
  if (!employeeId) return 'No employee number in Sisu, cannot be added'
  if (!uid) return 'No username in Sisu, cannot be added'
  return ''
}

const suotarRolesText = ({ suotarRoles }) => (suotarRoles.length ? suotarRoles.join(', ') : 'None')

// Users without the grader role must be options too, or the picker drops them on change
export const graderOptions = (graders, otherUsers = [], newGraders = []) =>
  _.sortBy(
    [
      ..._.uniqBy([...(graders || []), ...otherUsers], 'id').map((user) => ({
        key: user.id,
        value: user.id,
        text: user.name
      })),
      ...newGraders.map((newGrader) => ({
        key: `new-${newGrader.employeeId}`,
        value: `new-${newGrader.employeeId}`,
        text: newGrader.name,
        newGrader
      }))
    ],
    'text'
  )

export const selectedGraderOptions = (options, { graders, newGraders }) =>
  options.filter((option) =>
    option.newGrader
      ? newGraders.some(({ employeeId }) => employeeId === option.newGrader.employeeId)
      : graders.includes(option.value)
  )

export const selectGraderOptions = (data, options) => ({
  ...data,
  graders: options.filter(({ newGrader }) => !newGrader).map(({ value }) => value),
  newGraders: options.filter(({ newGrader }) => newGrader).map(({ newGrader }) => newGrader)
})

export const candidateUsers = (candidates) =>
  (candidates || []).filter(({ userId }) => userId).map(({ userId, name }) => ({ id: userId, name }))

// Fetching preselects those who already grade; the rest are left to the admin
export const useGraderCandidates = (setData) => {
  const [fetched, setFetched] = useState({})

  const fetchCandidates = async (courseCode) => {
    try {
      const { data: candidates } = await callApi(`/courses/${encodeURIComponent(courseCode)}/responsibles`)
      setFetched({ courseCode, candidates })
      const graderIds = candidates
        .filter(({ userId, suotarRoles }) => userId && suotarRoles.includes('Grader'))
        .map(({ userId }) => userId)
      setData((current) => ({ ...current, graders: _.uniq([...current.graders, ...graderIds]) }))
    } catch (e) {
      setFetched({ courseCode, error: String(e.response?.data?.error ?? e.response?.data ?? e.message) })
    }
  }

  return { ...fetched, fetchCandidates }
}

const isSelected = (candidate, { graders, newGraders }) =>
  candidate.userId
    ? graders.includes(candidate.userId)
    : newGraders.some(({ employeeId }) => employeeId === candidate.employeeId)

const toggle = (candidate, data, selected) => {
  const { graders, newGraders } = data
  if (candidate.userId) {
    return {
      ...data,
      graders: selected ? _.uniq([...graders, candidate.userId]) : graders.filter((id) => id !== candidate.userId)
    }
  }
  const { employeeId, uid, name, email } = candidate
  const rest = newGraders.filter((grader) => grader.employeeId !== employeeId)
  return { ...data, newGraders: selected ? [...rest, { employeeId, uid, name, email }] : rest }
}

export default ({ candidates, error, data, setData, courseCode }) => {
  if (error) return <Alert severity="error">Fetching the graders failed: {error}</Alert>
  if (!candidates) return null
  if (!candidates.length) return <Alert severity="info">No responsible persons found in Sisu for {courseCode}</Alert>

  return (
    <Box data-cy="grader-candidates">
      <Typography variant="body2" sx={{ mb: 1 }}>
        Responsible persons of the course in Sisu. Those added without access can only be chosen as the grader by KOPA
        users.
      </Typography>
      <Table size="small" sx={styles.table}>
        <TableHead>
          <TableRow>
            <TableCell padding="none" sx={styles.button} />
            <TableCell>Name</TableCell>
            <TableCell>Roles</TableCell>
            <TableCell sx={styles.last}>Suotar roles</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {candidates.map((candidate) => (
            <TableRow key={candidate.personId} data-cy={`grader-candidate-${candidate.name}`}>
              <TableCell padding="none" sx={styles.button}>
                {isSelected(candidate, data) ? (
                  <IconButton
                    size="small"
                    color="error"
                    aria-label="Remove from graders"
                    data-cy="remove-grader"
                    onClick={() => setData(toggle(candidate, data, false))}
                  >
                    <RemoveIcon fontSize="small" />
                  </IconButton>
                ) : (
                  <Tooltip title={cannotBeAdded(candidate)}>
                    <span>
                      <IconButton
                        size="small"
                        color="success"
                        aria-label="Add to graders"
                        data-cy="add-grader"
                        disabled={Boolean(cannotBeAdded(candidate))}
                        onClick={() => setData(toggle(candidate, data, true))}
                      >
                        <AddIcon fontSize="small" />
                      </IconButton>
                    </span>
                  </Tooltip>
                )}
              </TableCell>
              <TableCell>{candidate.name}</TableCell>
              <TableCell>{candidate.roles.join(', ')}</TableCell>
              <TableCell sx={styles.last}>{suotarRolesText(candidate)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  )
}
