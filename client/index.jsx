import App from '@client/components/App'
import ErrorBoundary from '@client/components/ErrorBoundary'
import theme from '@client/theme'
import { hasHeaders, setHeaders } from '@client/utils/fakeShibboleth'
import store from '@client/utils/store'
import { CssBaseline } from '@mui/material'

import '@client/assets/custom.css'
import { ThemeProvider } from '@mui/material/styles'
import * as Sentry from '@sentry/react'
import { createRoot } from 'react-dom/client'
import { Provider } from 'react-redux'
import { BrowserRouter } from 'react-router-dom'

/**
 * The frontend reports to its own Sentry project, separate from the backend's, so a
 * student's browser crash and a cron failure are not in the same inbox. A DSN is
 * write-only and ships in the bundle regardless, so there is nothing to hide here.
 */
if (process.env.NODE_ENV === 'production')
  Sentry.init({
    dsn: 'https://66080a276256201f8713622742a935f2@toska.it.helsinki.fi/33',
    environment: process.env.NODE_ENV,
    release: import.meta.env.VITE_SENTRY_RELEASE,
    normalizeDepth: 10
  })

const root = createRoot(document.getElementById('root'))

const render = () =>
  root.render(
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Provider store={store}>
        <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/+$/, '') || '/'}>
          <ErrorBoundary>
            <App />
          </ErrorBoundary>
        </BrowserRouter>
      </Provider>
    </ThemeProvider>
  )

// Tint the background in dev so a local tab is never mistaken for production.
if (process.env.NODE_ENV === 'development') document.body.classList.add('dev-env')

// A fresh browser starts as the dev admin; after that the fake Shibboleth menu decides.
if (process.env.NODE_ENV === 'development' && !hasHeaders()) setHeaders('admin')

render()
