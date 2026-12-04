import { Box } from '@mui/material'

export default ({ icon, children }) => (
  <Box
    component="span"
    sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, '& svg': { fontSize: '1.125rem' } }}
  >
    {icon}
    {children}
  </Box>
)
