const { defineConfig, devices } = require('@playwright/test')

// vite.config.mjs pins the test client to 8001 and proxies /api to express on 8002
const APP_URL = 'http://localhost:8001'
const IMPORTER_PORT = '8003'
const IMPORTER_URL = `http://localhost:${IMPORTER_PORT}/`
const CI = !!process.env.CI

module.exports = defineConfig({
  testDir: 'e2e',
  // Every test re-seeds the one database, so no two may run at once
  workers: 1,
  forbidOnly: CI,
  reporter: CI ? [['list'], ['html', { open: 'never' }]] : [['list'], ['html', { open: 'on-failure' }]],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: APP_URL,
    testIdAttribute: 'data-cy',
    timezoneId: 'Europe/Helsinki',
    viewport: { width: 1600, height: 1200 },
    trace: 'retain-on-failure'
  },
  webServer: [
    {
      command: 'node e2e-importer/index.js',
      url: `${IMPORTER_URL}grades`,
      env: { PORT: IMPORTER_PORT },
      reuseExistingServer: !CI
    },
    {
      // Locally, server edits restart it while `test:e2e:ui` stays open; the client has Vite HMR
      command: CI ? 'node index.js' : 'npx nodemon --quiet index.js',
      url: APP_URL,
      reuseExistingServer: !CI,
      // E2E_SERVER_LOGS=1 shows the app's own log, which is quiet otherwise
      stdout: process.env.E2E_SERVER_LOGS ? 'pipe' : 'ignore',
      timeout: 60_000,
      // Values set here win over the developer's .env, which dotenv only fills in around them:
      // every outside service points at the importer mock, and no real credential is sent.
      env: {
        NODE_ENV: 'test',
        NODE_OPTIONS: '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON',
        PORT: '8001',
        TZ: 'Europe/Helsinki',
        TEST_DATABASE_URL: 'postgres://postgres:postgres@localhost:5433/postgres',
        IMPORTER_DB_API_URL: IMPORTER_URL,
        POST_IMPORTER_DB_API_URL: IMPORTER_URL,
        SEND_TO_SISU: 'true',
        EDUWEB_URL: IMPORTER_URL,
        MOOC_ADDRESS: IMPORTER_URL,
        NEW_MOOC_ADDRESS: IMPORTER_URL,
        IMPORTER_DB_API_TOKEN: '',
        EDUWEB_TOKEN: '',
        MOOC_TOKEN: '',
        NEW_MOOC_TOKEN: '',
        SUOTAR_TOKEN: '',
        EMAIL_ENABLED: 'false',
        IN_MAINTENANCE: ''
      }
    }
  ]
})
