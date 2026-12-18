import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import Http from './http.mjs'

const app = { config: { watch() {} } }
const basic = pair => 'Basic ' + Buffer.from(pair).toString('base64')

async function request(url, opts) {
  const fetch = mock.method(globalThis, 'fetch', async () => new Response(''))
  await new Http(app).httpRequest(url, opts)
  const [fetchedUrl, { headers }] = fetch.mock.calls[0].arguments
  return { url: String(fetchedUrl), authorization: headers.authorization }
}

describe('httpRequest()', () => {
  afterEach(() => mock.restoreAll())

  it('moves URL credentials to the authorization header, decoded', async () => {
    assert.deepEqual(await request('http://user:p%40ss@host/'), {
      url: 'http://host/',
      authorization: basic('user:p@ss'),
    })
  })
  it('keeps an explicit auth over URL credentials', async () => {
    assert.deepEqual(await request('http://user:pass@host/', { auth: 'foo:bar' }), {
      url: 'http://host/',
      authorization: basic('foo:bar'),
    })
  })
  it('uses the raw credential when it is not valid percent-encoding', async () => {
    assert.deepEqual(await request('http://user:50%@host/'), { url: 'http://host/', authorization: basic('user:50%') })
  })
  it('sends no authorization header without credentials', async () => {
    assert.deepEqual(await request('http://host/'), { url: 'http://host/', authorization: undefined })
  })
})
