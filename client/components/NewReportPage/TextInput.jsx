import { setNewRawEntriesAction, resetNewRawEntriesAction } from '@client/utils/redux/newRawEntriesReducer'
import { Box, TextField } from '@mui/material'
import { useDispatch, useSelector } from 'react-redux'

const INPUT_ROWS = 10
const ROW_HEIGHT = 23
const VERTICAL_PADDING = 33

export const INPUT_HEIGHT = `${INPUT_ROWS * ROW_HEIGHT + VERTICAL_PADDING}px`

export default ({ parseCSV }) => {
  const dispatch = useDispatch()
  const newRawEntries = useSelector((state) => state.newRawEntries)
  const graders = useSelector((state) => state.graders.data)

  const getGraderId = ({ graderId, uid }) => {
    const { employeeId } = graders.find((grader) => grader.uid === uid) || {}

    return employeeId || graderId || ''
  }

  const handleDataChange = (event) => {
    let rawData = event.target.value
    if (rawData === '') return dispatch(resetNewRawEntriesAction({ graderId: newRawEntries.graderId }))

    if (rawData.includes("'")) {
      rawData.split('\n').forEach((row) => {
        if (row[0] === "'") {
          const newRow = row.substring(1)
          rawData = rawData.replace(row, newRow)
        }
      })
    }

    const parsed = parseCSV(rawData.trim(), newRawEntries.defaultCourse)

    const data = parsed.map((entry) => ({ ...entry, graderId: getGraderId(entry) }))

    dispatch(
      setNewRawEntriesAction({
        ...newRawEntries,
        data,
        rawData
      })
    )
  }

  return (
    <Box sx={{ position: 'relative' }}>
      <TextField
        multiline
        fullWidth
        minRows={INPUT_ROWS}
        // required to prevent layout shift on tab change
        sx={{ '& .MuiInputBase-root': { minHeight: INPUT_HEIGHT } }}
        onChange={handleDataChange}
        placeholder="Add the course completion information here, formatted as in the instructions above."
        value={newRawEntries.rawData}
        disabled={newRawEntries.sending}
        slotProps={{ htmlInput: { 'data-cy': 'paste-field' } }}
      />
    </Box>
  )
}
