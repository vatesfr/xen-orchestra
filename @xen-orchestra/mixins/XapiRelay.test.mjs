// End to end: xen-api (transport `xo-proxy`) ↔ XAPI relay of an xo-server ↔ a minimal fake XAPI

import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { test } from 'node:test'
import { createClient } from 'xen-api'

import XapiRelay from './XapiRelay.mjs'

const listen = async server => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return server.address().port
}

async function waitFor(predicate, message) {
  const deadline = Date.now() + 10e3
  while (!predicate()) {
    assert.ok(Date.now() < deadline, 'timeout: ' + message)
    await new Promise(resolve => setTimeout(resolve, 10))
  }
}

// only what xen-api needs to connect, fetch and watch
function createFakeXapi() {
  const objects = new Map() // ref → { class, gen, record }
  const removed = [] // { class, gen, ref }
  let gen = 0
  let nSessions = 0
  let waiters = []
  const wake = () => {
    const w = waiters
    waiters = []
    w.forEach(fn => fn())
  }

  const xapi = {
    calls: 0,
    callsBySession: {},
    rrdRequests: [],
    set(cls, ref, record) {
      objects.set(ref, { class: cls, gen: ++gen, record })
      wake()
    },
    delete(ref) {
      removed.push({ class: objects.get(ref).class, gen: ++gen, ref })
      objects.delete(ref)
      wake()
    },
  }

  const eventsSince = token => {
    const events = []
    for (const { class: cls, gen, ref } of removed) {
      if (gen > token) {
        events.push({ class: cls.toLowerCase(), operation: 'del', ref })
      }
    }
    for (const [ref, { class: cls, gen, record }] of objects) {
      if (gen > token) {
        events.push({ class: cls.toLowerCase(), operation: 'mod', ref, snapshot: record })
      }
    }
    return events
  }

  const methods = {
    'system.listMethods': () => [
      'pool.get_all_records',
      'host.get_all_records',
      'VM.get_all_records',
      'task.get_all_records',
    ],
    'session.login_with_password': () => 'OpaqueRef:session' + ++nSessions,
    'session.logout': () => '',
    'event.inject': () => String(gen),
    async 'event.from'([, , token, timeout]) {
      let events = eventsSince(+token)
      if (events.length === 0) {
        await new Promise(resolve => {
          const timer = setTimeout(resolve, timeout * 1e3)
          timer.unref()
          waiters.push(() => {
            clearTimeout(timer)
            resolve()
          })
        })
        events = eventsSince(+token)
      }
      return { events, token: String(gen), valid_ref_counts: { task: 0 } }
    },
  }

  xapi.server = createServer(async (req, res) => {
    res.setHeader('content-type', 'application/json')
    const url = new URL(req.url, 'http://localhost')
    if (url.pathname === '/rrd_updates') {
      const start = +url.searchParams.get('start')
      const step = +url.searchParams.get('interval')
      xapi.rrdRequests.push(start)
      const data = []
      for (let t = xapi.rrdNow; t >= start; t -= step) {
        data.push({ t, values: [t, t + 0.5, 'NaN'] })
      }
      return res.end(
        JSON.stringify({
          meta: {
            start,
            step,
            end: xapi.rrdNow,
            legend: ['AVERAGE:host:h:cpu0', 'AVERAGE:host:h:other', 'AVERAGE:vm:v:cpu0'],
          },
          data,
        })
      )
    }

    let body = ''
    for await (const chunk of req) {
      body += chunk
    }
    const { id, method, params } = JSON.parse(body)
    ++xapi.calls
    if (typeof params[0] === 'string' && params[0].startsWith('OpaqueRef:session')) {
      const calls = (xapi.callsBySession[params[0]] ??= {})
      const name = /get_all_records$/.test(method) ? 'get_all_records' : method
      calls[name] = (calls[name] ?? 0) + 1
    }
    let result
    const getAllRecords = /^(.+)\.get_all_records$/.exec(method)
    if (getAllRecords !== null) {
      result = {}
      for (const [ref, { class: cls, record }] of objects) {
        if (cls === getAllRecords[1]) {
          result[ref] = record
        }
      }
    } else if (method in methods) {
      result = await methods[method](params)
    } else {
      return res.end(
        JSON.stringify({ jsonrpc: '2.0', id, error: { code: 1, message: 'MESSAGE_METHOD_UNKNOWN', data: [method] } })
      )
    }
    res.end(JSON.stringify({ jsonrpc: '2.0', id, result }))
  })

  xapi.set('host', 'OpaqueRef:host', { uuid: 'host', address: '127.0.0.1' })
  xapi.set('pool', 'OpaqueRef:pool', { uuid: 'pool', master: 'OpaqueRef:host', other_config: {} })
  for (let i = 0; i < 50; ++i) {
    xapi.set('VM', 'OpaqueRef:vm' + i, {
      uuid: 'vm' + i,
      name_label: 'VM ' + i,
      other_config: { a: 'x'.repeat(500), n: '0' },
    })
  }
  return xapi
}

test('XAPI relay', async t => {
  const fake = createFakeXapi()
  const xapiPort = await listen(fake.server)

  const httpServer = createServer((req, res) => res.writeHead(404).end())
  const sockets = new Set()
  httpServer.on('upgrade', (req, socket) => {
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
  })

  // the connection of the xo-server which hosts the relay
  const local = createClient({
    auth: { user: 'root', password: 'password' },
    debounce: 10,
    url: `http://127.0.0.1:${xapiPort}`,
  })
  await local.connect()
  await local.objectsFetched

  const users = { secret: { permission: 'admin' }, user: { permission: 'none' } }
  const app = {
    async authenticateUser({ token }) {
      const user = users[token]
      if (user === undefined) {
        throw new Error('invalid credentials')
      }
      return { user }
    },
    config: { getOptional: () => undefined },
    getAllXapis: () => ({ id: local }),
  }
  // eslint-disable-next-line no-new
  new XapiRelay(app, { httpServer })
  const proxyPort = await listen(httpServer)

  const connect = async (token = 'secret', target = `127.0.0.1:${xapiPort}`) => {
    const xapi = createClient({
      auth: { user: 'root', password: 'password' },
      debounce: 10,
      httpProxy: `http://${token}:@127.0.0.1:${proxyPort}`,
      transport: 'xo-proxy',
      url: `http://${target}`,
    })
    t.after(() => xapi.disconnect().catch(Function.prototype))
    await xapi.connect()
    return xapi
  }

  t.after(async () => {
    await local.disconnect().catch(Function.prototype)
    sockets.forEach(socket => socket.destroy())
    httpServer.close()
    fake.server.close()
    fake.server.closeAllConnections()
  })

  await t.test('only for administrators', async () => {
    await assert.rejects(connect('wrong'))
    await assert.rejects(connect('user'))
  })

  await t.test('only for a pool this xo-server is connected to', async () => {
    await assert.rejects(connect('secret', `localhost:${xapiPort}`))
  })

  const xapi = await connect()
  await xapi.objectsFetched
  const relay = xapi._transport.relay
  const vm = ref => xapi.getObjectByRef(ref)

  await t.test('the pool is fetched through the relay', () => {
    assert.equal(xapi.relayed, true)
    assert.equal(Object.keys(xapi.objects.indexes.type.VM).length, 50)
    assert.equal(vm('OpaqueRef:vm7').name_label, 'VM 7')
  })

  await t.test('a change only sends what changed, and the record is rebuilt', async () => {
    const before = relay.channel.receivedRaw
    const record = { uuid: 'vm7', name_label: 'VM 7', other_config: { a: 'x'.repeat(500), n: '1' } }
    fake.set('VM', 'OpaqueRef:vm7', record)
    await waitFor(() => vm('OpaqueRef:vm7').other_config.n === '1', 'update')
    assert.deepEqual({ ...vm('OpaqueRef:vm7').other_config }, record.other_config)
    const received = relay.channel.receivedRaw - before
    assert.ok(received < 200, `${received} bytes received for a one field change`)
  })

  await t.test('additions and removals', async () => {
    fake.set('VM', 'OpaqueRef:new', { uuid: 'new', name_label: 'new', other_config: {} })
    fake.delete('OpaqueRef:vm3')
    await waitFor(() => xapi.objects.all.new !== undefined && xapi.objects.all.vm3 === undefined, 'add and remove')
  })

  await t.test('an event which changes nothing is not transmitted twice', async () => {
    const record = { uuid: 'vm8', name_label: 'VM 8', other_config: { a: 'x'.repeat(500), n: '0' } }

    // first event after the fetch: delivered (as an "unchanged" marker), see the safety rule in XapiRelay.mjs
    fake.set('VM', 'OpaqueRef:vm8', record)
    fake.set('VM', 'OpaqueRef:vm9', { uuid: 'vm9', name_label: 'renamed', other_config: {} })
    await waitFor(() => vm('OpaqueRef:vm9').name_label === 'renamed', 'update')

    const { eventsReceived } = relay.stats
    fake.set('VM', 'OpaqueRef:vm8', { ...record })
    fake.set('VM', 'OpaqueRef:vm9', { uuid: 'vm9', name_label: 'renamed again', other_config: {} })
    await waitFor(() => vm('OpaqueRef:vm9').name_label === 'renamed again', 'update')
    assert.equal(relay.stats.eventsReceived, eventsReceived + 1)
  })

  await t.test('a broken connection is resumed without refetching', async () => {
    const { connections } = relay.stats
    sockets.forEach(socket => socket.destroy())

    // changes during the outage
    fake.set('VM', 'OpaqueRef:vm10', { uuid: 'vm10', name_label: 'changed offline', other_config: {} })
    fake.delete('OpaqueRef:vm11')

    await waitFor(() => vm('OpaqueRef:vm10').name_label === 'changed offline', 'update after resume')
    await waitFor(() => xapi.objects.all.vm11 === undefined, 'removal after resume')
    assert.equal(relay.stats.connections, connections + 1)
    assert.equal(relay.stats.resumptions, 1)
    assert.equal(xapi.status, 'connected')
  })

  await t.test('RRDs: filtered by metric, then only the new rows', async () => {
    const params = {
      address: `127.0.0.1:${xapiPort}`,
      metrics: { host: ['^cpu\\d+$'], vm: ['^cpu\\d+$'] },
      start: 1000,
      step: 5,
    }

    fake.rrdNow = 1020
    const first = await xapi.relayCall('rrd_updates', params)
    assert.deepEqual(first.meta.legend, ['AVERAGE:host:h:cpu0', 'AVERAGE:vm:v:cpu0'])
    assert.deepEqual(
      first.data.map(row => row.t),
      [1020, 1015, 1010, 1005, 1000]
    )
    assert.deepEqual(first.data[0].values, [1020, 'NaN'])

    fake.rrdNow = 1030
    const second = await xapi.relayCall('rrd_updates', { ...params, start: 1010 })
    assert.deepEqual(fake.rrdRequests, [1000, 1020], 'the second request only asks for what is missing')
    assert.deepEqual(second.meta.legend, first.meta.legend)
    assert.deepEqual(
      second.data.map(row => row.t),
      [1030, 1025, 1020, 1015, 1010]
    )
    assert.deepEqual(second.data[4].values, [1010, 'NaN'])
  })

  await t.test('disconnecting releases the connection', async () => {
    await xapi.disconnect()
    await waitFor(() => sockets.size === 0, 'connection closed')
  })
})

test('XAPI relay: the cache of the xo-server is the only one', async t => {
  const fake = createFakeXapi()
  const xapiPort = await listen(fake.server)
  const url = `http://127.0.0.1:${xapiPort}`
  const auth = { user: 'root', password: 'password' }

  // the connection of the local xo-server to the pool
  const local = createClient({ auth, debounce: 10, url })
  await local.connect()
  await local.objectsFetched
  const localSession = local.sessionId

  const httpServer = createServer((req, res) => res.writeHead(404).end())
  const sockets = new Set()
  httpServer.on('upgrade', (req, socket) => {
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
  })
  const app = {
    authenticateUser: async () => ({ user: { permission: 'admin' } }),
    config: { getOptional: () => undefined },
    getAllXapis: () => ({ id: local }),
  }
  // eslint-disable-next-line no-new
  new XapiRelay(app, { httpServer })
  const port = await listen(httpServer)

  const connect = async () => {
    const xapi = createClient({
      auth,
      debounce: 10,
      httpProxy: `http://token:@127.0.0.1:${port}`,
      transport: 'xo-proxy',
      url,
    })
    t.after(() => xapi.disconnect().catch(Function.prototype))
    await xapi.connect()
    await xapi.objectsFetched
    return xapi
  }

  t.after(async () => {
    await local.disconnect().catch(Function.prototype)
    sockets.forEach(socket => socket.destroy())
    httpServer.close()
    fake.server.close()
    fake.server.closeAllConnections()
  })

  const central = await connect()
  const other = await connect()
  const centralSession = central.sessionId
  assert.notEqual(centralSession, localSession)

  const same = xapi => {
    const a = local.objects.all
    const b = xapi.objects.all
    const ids = Object.keys(a)

    // the order of the records depends on the order of the responses
    return ids.length === Object.keys(b).length && ids.every(id => JSON.stringify(a[id]) === JSON.stringify(b[id]))
  }
  assert.ok(same(central))

  await t.test('changes of the cache reach every client', async () => {
    fake.set('VM', 'OpaqueRef:vm1', { uuid: 'vm1', name_label: 'renamed', other_config: { a: 'y', n: '1' } })
    fake.set('VM', 'OpaqueRef:new', { uuid: 'new', name_label: 'new VM', other_config: {} })
    fake.delete('OpaqueRef:vm2')
    await waitFor(
      () =>
        [central, other].every(
          xapi =>
            xapi.getObjectByRef('OpaqueRef:vm1').name_label === 'renamed' &&
            xapi.getObjectByRef('OpaqueRef:new', undefined) !== undefined &&
            xapi.getObjectByRef('OpaqueRef:vm2', undefined) === undefined
        ),
      'changes'
    )
    assert.ok(same(central))
    assert.ok(same(other))
  })

  await t.test('the relay does not fetch nor watch the pool for its clients', () => {
    const calls = fake.callsBySession[centralSession]

    // an empty class (here `task`) is asked to the pool: the cache cannot tell
    // whether it is empty or not followed
    assert.equal(calls.get_all_records, 1)
    assert.equal(calls['event.from'], undefined)

    // only one consumer of the events: the app itself
    const watchers = Object.keys(fake.callsBySession).filter(
      session => fake.callsBySession[session]['event.from'] !== undefined
    )
    assert.deepEqual(watchers, [localSession])
  })

  await t.test('a write of a client goes through its own session', async () => {
    await assert.rejects(central.call('VM.unknown_method', 'OpaqueRef:vm1'), { code: 'MESSAGE_METHOD_UNKNOWN' })
    assert.equal(fake.callsBySession[centralSession]['VM.unknown_method'], 1)
  })

  await t.test('a resumed session only receives what changed meanwhile', async () => {
    const { relay } = central._transport
    const { resumptions } = relay.stats
    sockets.forEach(socket => socket.destroy())
    fake.set('VM', 'OpaqueRef:vm3', { uuid: 'vm3', name_label: 'changed while away', other_config: {} })
    await waitFor(() => central.getObjectByRef('OpaqueRef:vm3').name_label === 'changed while away', 'resumption')
    assert.equal(relay.stats.resumptions, resumptions + 1)
    assert.ok(same(central))
  })

  await t.test('sessions end when the xo-server disconnects from the pool', async () => {
    await local.disconnect()
    await waitFor(() => sockets.size === 0, 'connections closed')
    await assert.rejects(connect())
  })
})
