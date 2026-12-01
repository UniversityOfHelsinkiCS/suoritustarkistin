import ConfirmPopover from '@client/components/ConfirmPopover'
import EditCourseForm from '@client/components/CoursesPage/EditCourseForm'
import { RowActions } from '@client/components/DataTable'
import FormDialog from '@client/components/FormDialog'
import { deleteCourseAction } from '@client/utils/redux/coursesReducer'
import { Button, Stack, Tooltip } from '@mui/material'
import { useDispatch, useSelector } from 'react-redux'

const DeleteConfirm = ({ close, onConfirm }) => {
  const { pending } = useSelector((state) => state.courses)

  return (
    <Stack direction="row" spacing={1}>
      <Button variant="outlined" onClick={close}>
        Cancel
      </Button>
      <Button
        variant="contained"
        color="error"
        data-cy="confirm-course-deletion-button"
        disabled={pending}
        onClick={() => {
          onConfirm()
          close()
        }}
      >
        Yes, delete the course
      </Button>
    </Stack>
  )
}

export default ({ course }) => {
  const dispatch = useDispatch()

  return (
    <RowActions>
      <FormDialog
        trigger={(open) => (
          <Button variant="contained" size="small" data-cy={`${course.courseCode}-edit-button`} onClick={open}>
            Edit
          </Button>
        )}
      >
        {(close) => <EditCourseForm course={course} close={close} />}
      </FormDialog>
      <ConfirmPopover
        trigger={(open) => (
          <Tooltip title={course.hasEntries ? 'Completions have been reported on this course' : ''}>
            <span>
              <Button
                variant="contained"
                size="small"
                color="error"
                data-cy="delete-course-button"
                disabled={course.hasEntries}
                onClick={open}
              >
                Delete
              </Button>
            </span>
          </Tooltip>
        )}
      >
        {(close) => <DeleteConfirm close={close} onConfirm={() => dispatch(deleteCourseAction(course.id))} />}
      </ConfirmPopover>
    </RowActions>
  )
}
