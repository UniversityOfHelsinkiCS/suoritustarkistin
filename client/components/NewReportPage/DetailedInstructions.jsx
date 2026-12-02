import { List, ListItem, Typography } from '@mui/material'

const container = {
  textAlign: 'left',
  width: '60em'
}

const title = {
  margin: '0 0 0.2em 0',
  fontWeight: 700
}

export default ({ instructions }) => (
  <div style={container}>
    <Typography variant="h5" component="h1" gutterBottom>
      Detailed instructions
    </Typography>
    <List>
      {instructions.map(({ title: heading, body }) => (
        <ListItem key={heading} sx={{ display: 'block', px: 0, py: 0.5 }}>
          <p style={title}>{heading}</p>
          {body}
        </ListItem>
      ))}
    </List>
  </div>
)
