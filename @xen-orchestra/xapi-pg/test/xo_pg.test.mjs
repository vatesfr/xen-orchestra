import * as assert from 'node:assert'
import { test } from 'node:test'
import { Pool } from 'pg'
import { EventStore } from '../src/event_store.mjs'
import { createPgTransport, refillDBEvents } from '../src/xo_pg.mjs'

test('createPgTransport checks the connection and wraps the transport', async t => {
  const queries = []
  let released = false
  let ended = false
  t.mock.method(Pool.prototype, 'connect', async () => ({
    query: async query => queries.push(query),
    release: () => {
      released = true
    },
  }))
  t.mock.method(Pool.prototype, 'end', async () => {
    ended = true
  })

  const calls = []
  const methods = ['VM.get_all_records', 'session.login_with_password']
  const params = ['user', 'password']
  const transportOptions = { endpoint: 'xapi' }
  const [createTransport, teardown] = await createPgTransport('postgres://localhost/test', options => {
    assert.strictEqual(options, transportOptions)
    return async (method, args) => {
      calls.push([method, args])
      return method === 'system.listMethods' ? methods : 'session-id'
    }
  })

  assert.deepStrictEqual(queries, ["SELECT 'checking connection'"])
  assert.strictEqual(released, true)
  assert.strictEqual(ended, false)
  const transport = createTransport(transportOptions)
  assert.strictEqual(await transport('session.login_with_password', params), 'session-id')
  assert.strictEqual(await transport('system.listMethods'), methods)
  assert.deepStrictEqual(calls, [
    ['system.listMethods', undefined],
    ['session.login_with_password', params],
  ])

  await teardown()
  assert.strictEqual(ended, true)
})

test('createPgTransport rejects when the connection check fails', async t => {
  const error = new Error('connection check failed')
  let released = false
  let ended = false
  t.mock.method(Pool.prototype, 'connect', async () => ({
    query: async () => {
      throw error
    },
    release: () => {
      released = true
    },
  }))
  t.mock.method(Pool.prototype, 'end', async () => {
    ended = true
  })

  await assert.rejects(
    createPgTransport('postgres://localhost/test', () => {}),
    error
  )
  assert.strictEqual(released, true)
  assert.strictEqual(ended, true)
})

test('createPgTransport preserves the initialization error when pool teardown fails', async t => {
  const initializationError = new Error('connection check failed')
  t.mock.method(Pool.prototype, 'connect', async () => ({
    query: async () => {
      throw initializationError
    },
    release: () => {},
  }))
  t.mock.method(Pool.prototype, 'end', async () => {
    throw new Error('pool teardown failed')
  })

  await assert.rejects(
    createPgTransport('postgres://localhost/test', () => {}),
    initializationError
  )
})

test('createPgTransport teardown ends its pool only once', async t => {
  t.mock.method(Pool.prototype, 'connect', async () => ({
    query: async () => ({ rows: [] }),
    release: () => {},
  }))
  let endCalls = 0
  let resolveEnd
  t.mock.method(Pool.prototype, 'end', () => {
    endCalls++
    return new Promise(resolve => {
      resolveEnd = resolve
    })
  })

  const [, teardown] = await createPgTransport('postgres://localhost/test', () => {})
  const firstTeardown = teardown()
  const secondTeardown = teardown()

  assert.strictEqual(firstTeardown, secondTeardown)
  assert.strictEqual(endCalls, 1)
  resolveEnd()
  await firstTeardown
})

for (const [description, end] of [
  [
    'rejects asynchronously',
    async () => {
      throw new Error('pool teardown failed')
    },
  ],
  [
    'throws synchronously',
    () => {
      throw new Error('pool teardown failed')
    },
  ],
]) {
  test(`createPgTransport teardown handles a pool that ${description}`, async t => {
    t.mock.method(Pool.prototype, 'connect', async () => ({
      query: async () => ({ rows: [] }),
      release: () => {},
    }))
    let endCalls = 0
    t.mock.method(Pool.prototype, 'end', () => {
      endCalls++
      return end()
    })

    const [, teardown] = await createPgTransport('postgres://localhost/test', () => {})
    const firstTeardown = teardown()
    const secondTeardown = teardown()

    assert.strictEqual(firstTeardown, secondTeardown)
    await firstTeardown
    assert.strictEqual(endCalls, 1)
  })
}

for (const options of [undefined, {}, { pgReadRpcFromDB: true }]) {
  test(`event.from refreshes from the database with options ${JSON.stringify(options)}`, async t => {
    t.mock.method(Pool.prototype, 'connect', async () => ({
      query: async () => ({ rows: [] }),
      release: () => {},
    }))
    let lastToken = '2'
    const steps = []
    t.mock.method(EventStore.prototype, 'getLastToken', async () => lastToken)
    t.mock.method(EventStore.prototype, 'ingestEvents', async (_client, batch, sessionId) => {
      steps.push(['ingest', batch.token, sessionId])
      lastToken = batch.token
    })
    const refreshed = { token: '3', events: [{ operation: 'add' }, { operation: 'mod' }], valid_ref_counts: {} }
    t.mock.method(EventStore.prototype, 'eventsFrom', async (_client, token) => {
      steps.push(['read', token, lastToken])
      return refreshed
    })

    const calls = []
    const createRealTransport = () => async (method, params) => {
      calls.push([method, params])
      if (method === 'system.listMethods') return ['pool.get_all_records']
      if (method === 'pool.get_all_records') return { 'OpaqueRef:pool': { uuid: 'pool-uuid' } }
      if (method === 'event.from') {
        steps.push(['rpc', params])
        return { token: '3', events: [], valid_ref_counts: {} }
      }
      throw new Error(`unexpected RPC: ${method}`)
    }
    const [createTransport, teardown] = await createPgTransport(
      'postgres://localhost/test',
      createRealTransport,
      options
    )
    t.after(teardown)
    const transport = createTransport({})
    await transport('pool.get_all_records', ['session'])
    calls.length = 0
    steps.length = 0
    lastToken = '2'

    assert.strictEqual(await transport('event.from', ['session', ['pool'], '1', 5]), refreshed)
    assert.deepStrictEqual(calls, [['event.from', ['session', ['pool'], '2', 5]]])
    assert.deepStrictEqual(steps, [
      ['rpc', ['session', ['pool'], '2', 5]],
      ['ingest', '3', 'session'],
      ['read', '1', '3'],
    ])
  })
}

test('initial event refill retries from an empty token when the stored token is lost', async t => {
  t.mock.method(Pool.prototype, 'connect', async () => ({
    query: async () => ({ rows: [] }),
    release: () => {},
  }))
  t.mock.method(EventStore.prototype, 'getLastToken', async () => 'stale-db-token')
  const ingested = []
  t.mock.method(EventStore.prototype, 'ingestEvents', async (_client, batch, sessionId, snapshotRecovery) => {
    ingested.push([batch.token, sessionId, snapshotRecovery])
  })

  const calls = []
  const batch = { token: 'fresh-token', events: [], valid_ref_counts: {} }
  const [createTransport, teardown] = await createPgTransport(
    'postgres://localhost/test',
    () => async (method, params) => {
      if (method === 'system.listMethods') return ['pool.get_all_records']
      if (method === 'pool.get_all_records') return { 'OpaqueRef:pool': { uuid: 'pool-uuid' } }
      if (method === 'event.from') {
        calls.push(params)
        if (params[2] === 'stale-db-token') {
          const error = new Error('events were lost')
          error.code = 'EVENTS_LOST'
          throw error
        }
        return batch
      }
      throw new Error(`unexpected RPC: ${method}`)
    }
  )
  t.after(teardown)

  const transport = createTransport({})
  await transport('pool.get_all_records', ['session'])

  assert.deepStrictEqual(calls, [
    ['session', ['pool'], 'stale-db-token', 0],
    ['session', ['pool'], '', 0],
  ])
  assert.deepStrictEqual(ingested, [['fresh-token', 'session', { expectedToken: 'stale-db-token' }]])
})

test('intercepted event.from retries its database refill from an empty token when events are lost', async t => {
  t.mock.method(Pool.prototype, 'connect', async () => ({
    query: async () => ({ rows: [] }),
    release: () => {},
  }))
  let lastToken = ''
  t.mock.method(EventStore.prototype, 'getLastToken', async () => lastToken)
  const ingested = []
  t.mock.method(EventStore.prototype, 'ingestEvents', async (_client, batch, sessionId, snapshotRecovery) => {
    ingested.push([batch.token, sessionId, snapshotRecovery])
    lastToken = batch.token
  })
  const refreshed = { token: 'result-token', events: [], valid_ref_counts: {} }
  t.mock.method(EventStore.prototype, 'eventsFrom', async () => refreshed)

  const calls = []
  const [createTransport, teardown] = await createPgTransport(
    'postgres://localhost/test',
    () => async (method, params) => {
      if (method === 'system.listMethods') return ['pool.get_all_records']
      if (method === 'pool.get_all_records') return { 'OpaqueRef:pool': { uuid: 'pool-uuid' } }
      if (method === 'event.from') {
        calls.push(params)
        if (params[2] === 'stale-db-token') {
          const error = new Error('events were lost')
          error.code = 'EVENTS_LOST'
          throw error
        }
        return { token: params[2] === '' ? 'recovered-token' : 'initial-token', events: [], valid_ref_counts: {} }
      }
      throw new Error(`unexpected RPC: ${method}`)
    }
  )
  t.after(teardown)

  const transport = createTransport({})
  await transport('pool.get_all_records', ['session'])
  lastToken = 'stale-db-token'
  calls.length = 0
  ingested.length = 0

  assert.strictEqual(await transport('event.from', ['session', ['pool'], 'requested-token', 5]), refreshed)
  assert.deepStrictEqual(calls, [
    ['session', ['pool'], 'stale-db-token', 5],
    ['session', ['pool'], '', 5],
  ])
  assert.deepStrictEqual(ingested, [['recovered-token', 'session', { expectedToken: 'stale-db-token' }]])
})

test('refillDBEvents propagates unrelated errors and does not retry failed recovery', async t => {
  t.mock.method(Pool.prototype, 'connect', async () => ({
    query: async () => ({ rows: [] }),
    release: () => {},
  }))

  for (const scenario of [
    {
      name: 'unrelated error',
      token: 'stale-db-token',
      errors: [new Error('unexpected failure')],
      expectedTokens: ['stale-db-token'],
    },
    {
      name: 'already-empty token',
      token: '',
      errors: [Object.assign(new Error('events were lost'), { code: 'EVENTS_LOST' })],
      expectedTokens: [''],
    },
    {
      name: 'empty-token retry failure',
      token: 'stale-db-token',
      errors: [Object.assign(new Error('events were lost'), { code: 'EVENTS_LOST' }), new Error('recovery failed')],
      expectedTokens: ['stale-db-token', ''],
    },
  ]) {
    const calls = []
    const dbPool = new Pool({ connectionString: 'postgres://localhost/test' })
    const eventStore = {
      getLastToken: async () => scenario.token,
      ingestEvents: async () => assert.fail('failed refills must not ingest events'),
    }
    const getBatch = async token => {
      calls.push(token)
      throw scenario.errors[calls.length - 1]
    }

    await assert.rejects(
      refillDBEvents(
        dbPool,
        eventStore,
        batch => batch,
        getBatch,
        () => 'session',
        0
      ),
      scenario.errors.at(-1)
    )
    assert.deepStrictEqual(calls, scenario.expectedTokens, scenario.name)
  }
})

test('event.from forwards the original request when database reads are disabled', async t => {
  t.mock.method(Pool.prototype, 'connect', async () => ({
    query: async () => ({ rows: [] }),
    release: () => {},
  }))
  const ingested = []
  const getLastToken = t.mock.method(EventStore.prototype, 'getLastToken', async () => 'db-token')
  t.mock.method(EventStore.prototype, 'ingestEvents', async (_client, batch, sessionId) => {
    ingested.push([batch, sessionId])
  })
  const eventsFrom = t.mock.method(EventStore.prototype, 'eventsFrom', async () => {
    throw new Error('unexpected database read')
  })

  const calls = []
  const batch = { token: 'next-token', events: [], valid_ref_counts: {} }
  const [createTransport, teardown] = await createPgTransport(
    'postgres://localhost/test',
    () => async (method, params) => {
      calls.push([method, params])
      if (method === 'system.listMethods') return ['pool.get_all_records']
      if (method === 'pool.get_all_records') return { 'OpaqueRef:pool': { uuid: 'pool-uuid' } }
      if (method === 'event.from') return batch
      throw new Error(`unexpected RPC: ${method}`)
    },
    { pgReadRpcFromDB: false }
  )
  t.after(teardown)
  const transport = createTransport({})
  await transport('pool.get_all_records', ['session'])
  calls.length = 0
  ingested.length = 0
  const initialTokenReads = getLastToken.mock.callCount()
  const params = ['session', ['VM'], 'requested-token', 5]

  assert.strictEqual(await transport('event.from', params), batch)
  assert.deepStrictEqual(calls, [['event.from', params]])
  assert.strictEqual(calls[0][1], params)
  assert.deepStrictEqual(ingested, [[batch, 'session']])
  assert.strictEqual(getLastToken.mock.callCount(), initialTokenReads)
  assert.strictEqual(eventsFrom.mock.callCount(), 0)
})
