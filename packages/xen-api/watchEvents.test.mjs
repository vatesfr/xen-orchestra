import { once } from 'node:events'
import { mock, test } from 'node:test'
import { strict as assert } from 'node:assert'

import { Xapi } from './index.mjs'

test('messages come from the first event.from, not from message.get_all_records', async () => {
  const messageEvent = ref => ({ class: 'message', operation: 'add', ref, snapshot: { uuid: ref, name: 'ALARM' } })

  const xapi = new Xapi({ url: 'https://user:password@192.0.2.1', watchEvents: false, debounce: 1 })
  xapi._sessionOpenWithFailover = async () => {}
  await xapi.connect()
  xapi._pool = { $ref: 'OpaqueRef:pool' }
  xapi._types = ['pool', 'message']
  xapi._lcToTypes = { __proto__: null }
  xapi._sessionCall = async () => 'token' // event.inject

  const fetched = []
  xapi._roCall = async method => {
    fetched.push(method)
    return { 'OpaqueRef:pool': { uuid: 'pool', other_config: {} } }
  }

  // event.from: a first sync with 2 messages, then a second one (after
  // EVENTS_LOST) where m1 no longer exists, then a response without events
  // which must not remove anything
  const responses = [
    { events: [messageEvent('m1'), messageEvent('m2')] },
    Object.assign(new Error('EVENTS_LOST'), { code: 'EVENTS_LOST' }),
    { events: [messageEvent('m2')] },
    { events: [] },
  ]
  const messages = () => Object.keys(xapi.objects.indexes.type.message ?? {})
  let afterFirstSync
  const done = new Promise(resolve => {
    xapi._call = async () => {
      const response = responses.shift()
      if (response === undefined) {
        resolve()
        return new Promise(() => {})
      }
      if (response instanceof Error) {
        afterFirstSync = messages()
        throw response
      }
      return { ...response, token: 'token', valid_ref_counts: {} }
    }
  })

  xapi.watchEvents()
  await done

  assert.deepEqual(fetched, ['pool.get_all_records', 'pool.get_all_records'])
  assert.deepEqual(afterFirstSync, ['m1', 'm2'])
  assert.deepEqual(messages(), ['m2'])
  assert.equal(xapi.objects.all.pool.$type, 'pool') // other objects are untouched
})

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

test('low bandwidth mode polls recent messages and does not watch message and role', async () => {
  const xapi = new Xapi({
    url: 'https://user:password@192.0.2.1',
    watchEvents: false,
    debounce: 1,
    lowBandwidth: true,
    lowBandwidthDebounce: 1,
    lowBandwidthMessagesInterval: 10,
  })
  xapi._sessionOpenWithFailover = async () => {}
  await xapi.connect()
  xapi._sessionId = 'session'
  xapi._pool = { $ref: 'OpaqueRef:pool' }
  xapi._types = ['pool', 'message', 'role']
  xapi._lcToTypes = { __proto__: null }

  const sessionCalls = []
  xapi._sessionCall = async (method, args) => {
    sessionCalls.push([method, args])
    return method === 'message.get_since' ? { m1: { uuid: 'm1', name: 'ALARM' } } : 'token' // event.inject
  }
  const fetched = []
  xapi._roCall = async method => {
    fetched.push(method)
    return { 'OpaqueRef:pool': { uuid: 'pool', other_config: {} } }
  }

  // a first response without events must not remove the polled messages
  const watched = []
  let n = 0
  const done = new Promise(resolve => {
    xapi._call = async (method, args) => {
      watched.push(args[1])
      if (++n === 2) {
        resolve()
        return new Promise(() => {})
      }
      return { events: [], token: 'token', valid_ref_counts: {} }
    }
  })

  xapi.watchEvents()
  await done

  assert.deepEqual(fetched, ['pool.get_all_records'])
  assert.deepEqual(watched[0], ['pool'])
  const since = sessionCalls.find(([method]) => method === 'message.get_since')
  assert.match(since[1][0], /^\d{8}T\d\d:\d\d:\d\dZ$/)
  assert.deepEqual(Object.keys(xapi.objects.indexes.type.message), ['m1'])

  xapi._sessionId = undefined // stops the poller
})

test('low bandwidth mode waits longer between event fetches, except after an action', async () => {
  const xapi = new Xapi({
    url: 'https://user:password@192.0.2.1',
    watchEvents: false,
    lowBandwidth: true,
    lowBandwidthDebounce: 5000,
    debounce: 10,
  })
  let t = Date.now()
  const idle = xapi._waitBeforeFetchingEvents()
  setTimeout(() => xapi._onAction('VM.start'), 50)
  await idle
  const woken = Date.now() - t
  assert.ok(woken >= 50 && woken < 1000, `woken after ${woken} ms`)

  // right after an action: the usual debounce
  t = Date.now()
  await xapi._waitBeforeFetchingEvents()
  assert.ok(Date.now() - t < 1000)

  // event/session/task calls are not actions
  xapi._lastActionTimestamp = 0
  const wait = xapi._waitBeforeFetchingEvents()
  xapi._onAction('task.create')
  const winner = await Promise.race([
    wait.then(() => 'woken'),
    new Promise(resolve => setTimeout(resolve, 300, 'still waiting')),
  ])
  assert.equal(winner, 'still waiting')
  xapi._onAction('VM.start') // let the test end
  await wait
})
