import { once } from 'node:events'
import { mock, test } from 'node:test'
import { strict as assert } from 'node:assert'

import { Xapi } from './index.mjs'

test('watchEvents() disconnects when an objects listener throws', async () => {
  const warn = mock.method(console, 'warn', () => {})
  const error = new Error('listener failure')

  const xapi = new Xapi({ url: 'https://user:password@192.0.2.1', watchEvents: false })
  xapi._sessionOpenWithFailover = async () => {}
  await xapi.connect()
  xapi._pool = { $ref: 'OpaqueRef:pool' }
  xapi._types = ['pool']
  xapi._sessionCall = async () => 'token' // event.inject
  xapi._roCall = async () => ({ 'OpaqueRef:pool': { uuid: 'pool-uuid', other_config: {} } }) // pool.get_all_records
  xapi.objects.on('add', () => {
    throw error
  })

  // fails instead of hanging when nothing disconnects
  const disconnected = once(xapi, 'disconnected', { signal: AbortSignal.timeout(2000) })
  xapi.watchEvents()
  await disconnected

  assert.equal(xapi.status, 'disconnected')
  assert.equal(warn.mock.calls[0].arguments[1], error)
})

test('event.from is limited by response time and inactivity, not by transfer duration', async () => {
  const xapi = new Xapi({ url: 'https://user:password@192.0.2.1', watchEvents: false })
  xapi._sessionOpenWithFailover = async () => {}
  await xapi.connect()
  xapi._pool = { $ref: 'OpaqueRef:pool' }
  xapi._types = ['pool']
  xapi._sessionCall = async () => 'token' // event.inject
  xapi._roCall = async () => ({ 'OpaqueRef:pool': { uuid: 'pool-uuid', other_config: {} } }) // pool.get_all_records

  const call = new Promise(resolve => {
    xapi._call = (method, args, timeout, requestOpts) => {
      resolve({ method, timeout, requestOpts })
      return new Promise(() => {})
    }
  })
  xapi.watchEvents()

  assert.deepEqual(await call, {
    method: 'event.from',
    // safety net only: on a slow link, a large response can take minutes to transfer
    timeout: 60 * 60 * 1e3,
    requestOpts: { headersTimeout: 66e3, bodyTimeout: 66e3 },
  })
})
