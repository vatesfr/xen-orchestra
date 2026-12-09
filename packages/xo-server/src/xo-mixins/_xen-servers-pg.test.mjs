import assert from 'node:assert/strict'
import EventEmitter from 'node:events'
import { afterEach, describe, it, mock } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { configure } from '@xen-orchestra/log/configure'

configure({ level: 'FATAL', transport: () => {} })

const DELAY = 100

const xapis = []
const pgPoolTeardownStates = []
const pgTransportCalls = []
const pgTransport = {}
let xapiConstructorError
let xapiConnectError
let pgTransportError

class FakeXapi extends EventEmitter {
  objects = Object.assign(new EventEmitter(), { all: {} })
  objectsFetched = Promise.resolve()
  pool = { $id: 'pool-1', $ref: 'OpaqueRef:pool', master: 'OpaqueRef:master', other_config: {}, uuid: 'pool-1' }
  readOnly = true
  status = 'connected'

  constructor(options) {
    super()
    if (xapiConstructorError !== undefined) {
      throw xapiConstructorError
    }
    this.options = options
    xapis.push(this)
  }

  async connect() {
    if (xapiConnectError !== undefined) {
      throw xapiConnectError
    }
  }

  async disconnect() {
    this.status = 'disconnected'
    this.emit('disconnected')
  }

  getObjectByRef() {
    return { uuid: 'host-1' }
  }

  _interruptOnDisconnect(promise) {
    return promise
  }

  watchEvents() {}
}

const xapiModuleUrl = new URL('../xapi/index.mjs', import.meta.url).href
const { default: _, ...xapiNamedExports } = await import(xapiModuleUrl)
mock.module(xapiModuleUrl, { defaultExport: FakeXapi, namedExports: xapiNamedExports })

const pgModuleUrl = new URL('../../../../@xen-orchestra/xapi-pg/src/xo_pg.mjs', import.meta.url).href
mock.module(pgModuleUrl, {
  namedExports: {
    createPgTransport: async (pgUrl, transport, options) => {
      pgTransportCalls.push({ pgUrl, transport, options })
      if (pgTransportError !== undefined) {
        throw pgTransportError
      }
      const state = { teardownCalls: 0 }
      pgPoolTeardownStates.push(state)
      let teardownPromise
      return [
        pgTransport,
        () =>
          (teardownPromise ??= Promise.resolve().then(() => {
            state.teardownCalls++
          })),
      ]
    },
  },
})

const { default: XenServers } = await import('./xen-servers.mjs')

const createXenServers = ({ pg = true, poolMarkingInterval = '1 hour', onServerUpdate } = {}) => {
  xapis.length = 0
  pgPoolTeardownStates.length = 0
  pgTransportCalls.length = 0

  const resolved = async () => {}
  const app = {
    addConfigManager() {},
    config: {
      get: key =>
        key === 'xapiOptions'
          ? {
              poolMarkingInterval,
              poolMarkingMaxAge: '1 hour',
              poolMarkingPrefix: 'xo:',
              ...(pg ? { pg: { pgUrl: 'postgres://localhost/test', max: 5 } } : {}),
            }
          : undefined,
      watchDuration: (_, cb) => cb(DELAY),
    },
    emit() {},
    hooks: new EventEmitter(),
    httpRequest() {},
    _objects: { set() {}, unset() {} },
    _redis: {
      del: resolved,
      get: async () => null,
      keys: async () => [],
      sAdd: resolved,
      set: resolved,
      sMembers: async () => [],
    },
  }
  const xenServers = new XenServers(app, { safeMode: true })
  app.hooks.emit('core started')

  const stored = {
    'server-1': {
      id: 'server-1',
      enabled: true,
      host: '192.0.2.1',
      password: 'secret',
      status: 'disconnected',
      username: 'root',
    },
  }
  xenServers._servers = {
    first: async id => (stored[id] === undefined ? undefined : { ...stored[id] }),
    update: async model => {
      if (onServerUpdate !== undefined) {
        await onServerUpdate(model)
      }
      Object.assign(stored[model.id], model)
    },
  }
  xenServers._autoReconnectXenServer = () => {}

  return {
    getServer: () => ({ ...stored['server-1'] }),
    xenServers,
  }
}

describe('PostgreSQL pool lifecycle for Xen servers', function () {
  afterEach(async function () {
    for (const xapi of xapis) {
      if (xapi.status !== 'disconnected') {
        await xapi.disconnect()
      }
    }
    await sleep(10)
  })

  it('closes the PostgreSQL pool when Xapi disconnects', async function () {
    const { xenServers } = createXenServers()
    await xenServers.connectXenServer('server-1')

    assert.equal(pgTransportCalls.length, 1)
    assert.equal(pgTransportCalls[0].pgUrl, 'postgres://localhost/test')
    assert.deepEqual(pgTransportCalls[0].options, { pgUrl: 'postgres://localhost/test', max: 5 })
    assert.equal(xapis[0].options.transport, pgTransport)

    await xapis[0].disconnect()

    assert.equal(pgPoolTeardownStates[0].teardownCalls, 1)
  })

  it('closes the PostgreSQL pool when Xapi connection setup fails', async function () {
    const { xenServers } = createXenServers()
    const error = new Error('connection failed')
    xapiConnectError = error

    try {
      await assert.rejects(xenServers.connectXenServer('server-1'), error)
    } finally {
      xapiConnectError = undefined
    }

    assert.equal(pgPoolTeardownStates[0].teardownCalls, 1)
  })

  it('closes the PostgreSQL pool when Xapi construction fails', async function () {
    const { xenServers } = createXenServers()
    const error = new Error('Xapi construction failed')
    xapiConstructorError = error

    try {
      await assert.rejects(xenServers.connectXenServer('server-1'), error)
    } finally {
      xapiConstructorError = undefined
    }

    assert.equal(pgPoolTeardownStates[0].teardownCalls, 1)
  })

  it('does not create a PostgreSQL transport when no PostgreSQL options are configured', async function () {
    const { xenServers } = createXenServers({ pg: false })
    await xenServers.connectXenServer('server-1')

    assert.equal(pgTransportCalls.length, 0)
    assert.equal(pgPoolTeardownStates.length, 0)
    assert.equal(xapis.length, 1)
    assert.equal(xapis[0].options.transport, undefined)
  })

  it('propagates PostgreSQL connection errors before updating the server or constructing Xapi', async function () {
    const { getServer, xenServers } = createXenServers()
    const error = new Error('PostgreSQL connection failed')
    pgTransportError = error

    try {
      await assert.rejects(xenServers.connectXenServer('server-1'), error)
    } finally {
      pgTransportError = undefined
    }

    assert.equal(xapis.length, 0)
    assert.equal(getServer().status, 'disconnected')
    assert.equal(pgPoolTeardownStates.length, 0)
  })

  it('closes the PostgreSQL pool when updating the server fails', async function () {
    const { getServer, xenServers } = createXenServers({
      onServerUpdate: async () => {
        throw new Error('server update failed')
      },
    })

    await assert.rejects(xenServers.connectXenServer('server-1'), /server update failed/)

    assert.equal(xapis.length, 0)
    assert.equal(getServer().status, 'disconnected')
    assert.equal(pgPoolTeardownStates[0].teardownCalls, 1)
  })

  it('closes the PostgreSQL pool when duration parsing fails before Xapi construction', async function () {
    const { getServer, xenServers } = createXenServers({ poolMarkingInterval: 'not a duration' })

    await assert.rejects(xenServers.connectXenServer('server-1'))

    assert.equal(xapis.length, 0)
    assert.equal(getServer().status, 'connecting')
    assert.equal(pgPoolTeardownStates[0].teardownCalls, 1)
  })
})
