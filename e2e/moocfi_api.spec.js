import { expect, headersFor, test } from './fixtures'

// The mooc.fi API is exercised by the node:test suites. This one call proves the router, the
// key guard and the importer client are wired into the running app.

test.use({ seed: 'no-entries' })

test('resolves a student number with a key an admin issued', async ({ request }) => {
  const issued = await request.post('/api/api_keys', {
    headers: headersFor('admin'),
    data: { name: 'playwright', client: 'moocfi' }
  })
  const { token } = await issued.json()

  // From e2e-importer/data.json, which answers with every student whatever is asked
  const response = await request.post('/api/moocfi/persons/resolve-by-student-numbers', {
    headers: { authorization: `Bearer ${token}` },
    data: [{ requestItemId: 'person-1', studentNumber: '014979622' }]
  })

  expect(response.status()).toBe(200)
  expect(await response.json()).toEqual([
    {
      requestItemId: 'person-1',
      status: 'ok',
      code: 'personFound',
      result: { studentNumber: '014979622', personId: 'hy-hlo-125563414', firstNames: 'Alpo', lastName: 'Petras' }
    }
  ])
})
