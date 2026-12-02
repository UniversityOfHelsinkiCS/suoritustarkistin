# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Suotar (suoritustarkistin) — a University of Helsinki tool for registering course completions
into Sisu. Graders paste/upload rows of completions; Suotar validates them against student,
enrolment and attainment data fetched from external services, then forwards them to Sisu.
Cron jobs additionally poll MOOC courses weekly and register completions automatically.

Express + Sequelize/Postgres backend, React + Redux (thunk) + MUI frontend, Vite build,
Playwright E2E. Backend is CommonJS with `module-alias` path aliases: `@server` → `server/`,
`@shared` → `utils/`. Registered in `index.js`, declared in `package.json._moduleAliases`.

## Commands

```bash
npm run dev                    # full dev stack in docker (app :8000, adminer :8081)
npm run lint                   # oxlint (pre-commit hook runs this)
npm run format                 # oxfmt
npm test                       # everything: integration, then e2e
npm run test:integration:local # node --test on {server,utils,client}/**/*.test.js, against the test db
npm run test:e2e               # Playwright, ~1 min; append a spec path to run just that file
npm run test:e2e:ui            # Playwright UI mode: pick, watch and step through tests
npm run test:db:down           # stop the test db when done
./scripts/get_prod_db.sh       # pull production data for local debugging
```

Node 24 (`.nvmrc`, `engines`). `.npmrc` sets `ignore-scripts=true`, so husky hooks need
`npm run prepare` manually after install. Requires a `.env` based on `.env.template` for dev.

CI (`.github/workflows/ci.yml`) runs three jobs: `lint:quiet`, `test:integration`, `test:e2e`.

E2E runs on the host (one-time `npx playwright install chromium`). Docker only provides the
test Postgres (`docker-compose.test.yml`, :5433); `playwright.config.js` starts the importer
mock (:8003) and the app (`NODE_ENV=test`, :8001, restarted by nodemon on server edits)
itself, with every outside service pointed at the mock. Each test re-seeds through
`/api/seed/*`, so they run one at a time and any single test can run alone (`-g`). A failure
leaves a trace (`npx playwright show-trace`) and opens the HTML report; `E2E_SERVER_LOGS=1`
adds the app's log to the output.

## Testing

A test earns its place only if it (1) fails for a realistic bug in the behaviour it claims,
(2) stays green through refactors, renames, restyles and unrelated fixture changes, and (3) is
the cheapest stable test that catches that bug. Avoid:

- Assertions that cannot fail: tautologies, checking what a mock was told to return,
  status-only or `toBeDefined`-style checks, conditional assertions, absence checks made
  before the page has rendered.
- Coupling to internals: call counts and argument shapes of the repo's own modules (outbound
  calls to outside systems are behaviour), mocking the repo's own modules, CSS-class or DOM
  structure selectors, volatile values (ids, timestamps, unordered collections), state shared
  between tests.
- Redundancy: one test per function or branch instead of per behaviour, inputs that do not
  differ in a way that matters, the same rule at several levels, shared behaviour (auth, the
  batch envelope) re-tested in every suite that uses it.

Test at the most stable boundary that can express the rule: pure functions directly, endpoints
over HTTP, e2e for journeys and wiring. Snapshots and exact UI copy are fine. One behaviour per
test; a long e2e journey uses `test.step`. When deleting or merging, name what still covers the
behaviour, and check history first: an oddly specific test is often a regression test.

## Architecture

### Request path

`index.js` → dotenv → module-alias → `server/instrument.js` (Sentry, must load before
`./server`) → `server/index.js`. That file builds the express app, mounts `/api` from
`server/utils/routes.js`, and diverges by environment:

- **dev/test**: express listens on `PORT + 1`; `server/index.js` itself starts the Vite dev
  server on `PORT`, which proxies `/api` to express. Only the Vite port is published, so the
  browser and Playwright hit `PORT`.
- **production**: `vite build` output in `dist/` is served statically by express on `PORT`,
  with `app.get('/{*splat}')` for client-side routing. Shibboleth charset middleware is added.

Middleware order matters and is commented in place: Sentry's express error handler must sit
after all routes but before the final 500 handler; the 404 handler catches unmatched routes.

### Auth & permissions

`parseUser`/`currentUser` in `server/utils/middleware.js` build `req.user` from Shibboleth
headers (`SHIBBOLETH_HEADERS`); in dev `client/utils/fakeShibboleth.js` fakes them from
localStorage, and `e2e/fixtures.js` sets the same item for tests. Authorization is route-level
middleware from `server/utils/permissions.js`: `checkGrader`, `checkAdmin`, `checkIdMatch`,
per-resource checks (`deleteSingleEntry` etc.), and `checkToken` for the machine-to-machine
`POST /api/create` endpoint (`SUOTAR_TOKEN`).
Routes are grouped into sub-routers by required permission in `server/utils/routes.js`.

### Data pipeline

The central flow is **raw entries → entries → Sisu**:

1. A report arrives as raw rows (`client/utils/inputParser.js` parses the paste/file format
   documented in README) → `rawEntryController` → `raw_entries` table.
2. `server/scripts/processEntries.js` "mankels" raw entries into `entries`: fetches persons,
   grades, enrolments, study rights and earlier attainments from importer, matches each
   completion to the right course unit realisation by attainment date, and resolves study
   rights. Failures get a reason from `server/utils/failureReasons.js`; completions missing an
   enrolment go to **enrolment limbo** and are retried by cron.
3. `server/utils/sendToSisu.js` posts entries to the importer's Sisu endpoints.
4. `checkSisEntries.js` polls back registration status; `refreshEntries.js` refreshes it.

Variants of step 2 exist per source: `processMoocEntries`, `processNewMoocEntries`,
`processEoaiEntries`, `processBaiIntermediateEntries`, `processBaiAdvancedEntries`,
`processExtraEntries`, `processManualEntry`, dispatched by `chooseAutomatedScript.js`.

`server/utils/earlierCompletions.js` decides whether a completion is a duplicate or must beat
every earlier attainment.

### External services

`server/services/`: `importer.js` (Sisu data via importer-db-api — the main dependency),
`eduweb.js`, `pointsmooc.js`, `newMooc.js`. Axios instances and agents live in
`server/config/` (`importerApi.js`, `moocApi.js`, `newMoocApi.js`, `httpAgents.js`).
Tokens come from env (`IMPORTER_DB_API_TOKEN`, `EDUWEB_TOKEN`, `MOOC_TOKEN`).

In E2E all of this is faked: `e2e-importer/` is a static fixture replayer that ignores request
bodies. No secrets needed to run tests.

### Cron

`server/scripts/cronjobs.js` plus explicit `cron.schedule` calls in `server/index.js`.
Guarded by `inProduction && EDUWEB_TOKEN && MOOC_TOKEN && !IN_MAINTENANCE` —
setting `IN_MAINTENANCE` also flips the client into `MaintenanceView` via `GET /api/status`.

### Database

Sequelize models auto-loaded and associated in `server/models/index.js`; connection config per
`NODE_ENV` in `config/config.js` (test reads `TEST_DATABASE_URL`). Schema changes go
in `migrations/` (umzug, run on startup from `server/database/connection.js`) — never edit an
applied migration. `server/controllers/seedController.js` exposes `/api/seed/*` test-data
routes **only** outside production; every e2e test re-seeds through them.

### Client

`client/index.jsx` → `App.jsx` → `Router.jsx` with `ProtectedRoute`. State is Redux with one
reducer per domain in `client/utils/redux/`, all async work through thunks calling
`client/utils/apiConnection.js`. Pages under `client/components/` mirror the backend domains
(NewReportPage, ReportsPage, CoursesPage, UsersPage, AutomatedReportsPage, ApiChecks, Sandbox).
MUI theme in `client/theme.js`.
