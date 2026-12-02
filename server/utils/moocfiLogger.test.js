const { test, afterEach, beforeEach, describe, mock } = require('node:test')
const assert = require('node:assert')

require('../test/helpers')

const logger = require('@server/utils/logger')
const { moocfiLogger, endpointLabel, ENDPOINTS } = require('./moocfiLogger')

const emitted = (level) => logger[level].mock.calls[0].arguments[0]

describe('moocfiLogger', () => {
  beforeEach(() => {
    for (const level of ['info', 'warn', 'error']) mock.method(logger, level, () => {})
  })

  afterEach(() => mock.restoreAll())

  test('names the api and endpoint on the line so a filter can select them', () => {
    moocfiLogger('/attainments/import').info('sent', { amount: 3 })

    const line = emitted('info')
    assert.strictEqual(line.api, 'moocfi')
    assert.strictEqual(line.endpoint, '/attainments/import')
    assert.strictEqual(line.message, 'sent')
    assert.strictEqual(line.amount, 3)
  })

  test('emits no labels at all', () => {
    const log = moocfiLogger('/enrolments/resolve')
    log.info('resolved')

    const line = emitted('info')
    assert.strictEqual(line.requestId, log.requestId)
    // winston-loki turns `labels` into Loki stream labels, and this deployment indexes only
    // app, environment and level. requestId especially would be one stream per request.
    assert.ok(!('labels' in line), 'a labels key here silently adds indexed streams')
  })

  test('gives every line of one request the same requestId, and different requests different ones', () => {
    const log = moocfiLogger('/attainments/verify')
    log.info('first')
    log.info('second')

    assert.strictEqual(logger.info.mock.calls[0].arguments[0].requestId, log.requestId)
    assert.strictEqual(logger.info.mock.calls[1].arguments[0].requestId, log.requestId)
    assert.notStrictEqual(moocfiLogger('/attainments/verify').requestId, log.requestId)
  })

  test('resolves every known endpoint the same way for both callers', () => {
    // A handler sees the path relative to /api; the auth guard, mounted on a path prefix,
    // sees the original url. Express routes a trailing slash to the same handler.
    for (const endpoint of ENDPOINTS) {
      for (const path of [
        endpoint,
        `/api/moocfi${endpoint}`,
        `/api/moocfi${endpoint}?retry=1`,
        `/api/moocfi${endpoint}/`,
        `/api/moocfi${endpoint}/?retry=1`
      ]) {
        assert.strictEqual(endpointLabel(path), endpoint, path)
      }
    }
  })

  test('caps the endpoint at the known ones, whatever it is handed', () => {
    // The guard runs before routing, so an unrouted path reaches it. Passing the path through
    // would put whatever a scanner tries in the field a dashboard filters on.
    assert.strictEqual(endpointLabel('/api/moocfi/persons/whatever-was-asked-for'), 'other')
    assert.strictEqual(endpointLabel(''), 'other')
    assert.strictEqual(endpointLabel(undefined), 'other')

    moocfiLogger('/api/moocfi/persons/nope').info('unrouted')
    assert.strictEqual(emitted('info').endpoint, 'other')
  })
})
