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

test('hosts and VMs are emitted before the other classes, then again once their links can be resolved', async () => {
  const xapi = new Xapi({ url: 'https://user:password@192.0.2.1', watchEvents: false, debounce: 1 })
  xapi._sessionOpenWithFailover = async () => {}
  await xapi.connect()
  xapi._pool = { $ref: 'OpaqueRef:pool' }
  xapi._lcToTypes = { __proto__: null }
  xapi._sessionCall = async () => 'token' // event.inject

  // the types are only listed after the first objects
  const calls = []
  xapi._call = async method => {
    calls.push(method)
    if (method === 'system.listMethods') {
      return ['pool.get_all_records', 'host.get_all_records', 'VM.get_all_records', 'VBD.get_all_records']
    }
    return new Promise(() => {}) // event.from
  }

  let releaseRest
  const restFetched = new Promise(resolve => {
    releaseRest = resolve
  })
  xapi._roCall = async (method, args) => {
    calls.push(args === undefined ? method : `${method} ${args[0]}`)
    switch (method) {
      case 'pool.get_all_records':
        return { 'OpaqueRef:pool': { uuid: 'pool', other_config: {} } }
      case 'host.get_all_records':
        return { 'OpaqueRef:host': { uuid: 'host' } }
      case 'VM.get_all_records_where':
        return args[0].includes('"false"')
          ? { 'OpaqueRef:vm': { uuid: 'vm', VBDs: ['OpaqueRef:vbd'] } }
          : { 'OpaqueRef:template': { uuid: 'template', VBDs: [] } }
      case 'VBD.get_all_records':
        await restFetched
        return { 'OpaqueRef:vbd': { uuid: 'vbd' } }
    }
    return {}
  }

  const emitted = []
  xapi.objects.on('add', objects => emitted.push(['add', Object.keys(objects).sort()]))
  xapi.objects.on('update', objects => emitted.push(['update', Object.keys(objects).sort()]))

  xapi.watchEvents()
  while (!calls.includes('VBD.get_all_records')) {
    await new Promise(resolve => setTimeout(resolve, 5))
  }

  // shown first, while the rest is still being downloaded
  assert.deepEqual(emitted, [['add', ['host', 'pool', 'vm']]])
  assert.ok(
    calls.indexOf('system.listMethods') > calls.indexOf('VM.get_all_records_where field "is_a_template" = "false"')
  )

  releaseRest()
  await xapi.objectsFetched

  assert.deepEqual(emitted.slice(1), [
    ['add', ['template', 'vbd']],
    ['update', ['host', 'pool', 'vm']],
  ])
  assert.ok(!calls.includes('VM.get_all_records'))
})

test('what is shown first is fetched once, when opening the session, after the event token', async () => {
  const xapi = new Xapi({ url: 'https://user:password@192.0.2.1', watchEvents: false, debounce: 1 })
  xapi._sessionOpenWithFailover = () => xapi._sessionOpen()

  const calls = []
  xapi._call = async (method, args) => {
    calls.push(method === 'event.inject' ? `${method} ${args[1]}` : method)
    switch (method) {
      case 'session.login_with_password':
        return 'OpaqueRef:session'
      case 'event.inject':
        assert.equal(args[2], 'OpaqueRef:session')
        return 'token'
      case 'pool.get_all_records':
        return { 'OpaqueRef:pool': { uuid: 'pool', other_config: {} } }
      case 'host.get_all_records':
        return { 'OpaqueRef:host': { uuid: 'host', address: '192.0.2.1' } }
      case 'VM.get_all_records_where':
        assert.equal(args[1], 'field "is_a_template" = "false"')
        return { 'OpaqueRef:vm': { uuid: 'vm' } }
      case 'SR.get_all_records':
        throw new Error('fetched again by the event loop')
      case 'system.listMethods':
        return ['pool.get_all_records', 'host.get_all_records', 'SR.get_all_records', 'VM.get_all_records']
      case 'event.from':
        return new Promise(() => {})
    }
    return {}
  }
  const fetchedByEventLoop = []
  xapi._roCall = async (method, args) => {
    fetchedByEventLoop.push(args === undefined ? method : `${method} ${args[0]}`)
    return method === 'SR.get_all_records' ? { 'OpaqueRef:sr': { uuid: 'sr' } } : {}
  }

  // the event loop is waiting for the connection, as in xo-server
  xapi.watchEvents()
  await xapi.connect()
  await xapi.objectsFetched

  assert.deepEqual(Object.keys(xapi.objects.all).sort(), ['host', 'pool', 'sr', 'vm'])

  // the token is computed first, on an object which does not generate an event
  assert.deepEqual(calls.slice(0, 2), ['session.login_with_password', 'event.inject session'])
  assert.equal(calls.filter(_ => _.startsWith('event.inject')).length, 1)

  // only what failed, and the templates
  assert.deepEqual(fetchedByEventLoop, [
    'SR.get_all_records',
    'VM.get_all_records_where field "is_a_template" = "true"',
  ])
})
