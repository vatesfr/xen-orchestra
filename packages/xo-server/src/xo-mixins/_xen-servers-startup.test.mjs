import assert from 'node:assert/strict'
import { describe, it, mock } from 'node:test'
import { setImmediate as nextTick } from 'node:timers/promises'
import { configure } from '@xen-orchestra/log/configure'
import Hooks from '@xen-orchestra/mixins/Hooks.mjs'

configure({ level: 'FATAL', transport: () => {} })

// the server records, as saved in Redis
let stored

class FakeServers {
  async exists() {
    return Object.keys(stored).length !== 0
  }

  async get() {
    return Object.values(stored).map(server => ({ ...server }))
  }

  async update(models) {
    for (const model of Array.isArray(models) ? models : [models]) {
      stored[model.id] = { ...model }
    }
  }
}

const serverModelUrl = new URL('../models/server.mjs', import.meta.url).href
mock.module(serverModelUrl, { namedExports: { Servers: FakeServers } })

// not running in a VM
const xenStoreUrl = new URL('../_XenStore.mjs', import.meta.url).href
mock.module(xenStoreUrl, {
  namedExports: {
    read: async key => (key === 'vm' ? '/vm/00000000-0000-0000-0000-000000000000' : '[]'),
    rm: async () => {},
  },
})

const { default: XenServers } = await import('./xen-servers.mjs')

const createApp = () => {
  stored = {
    'server-1': { id: 'server-1', enabled: true, host: '192.0.2.1', status: 'connected' },
    'server-2': { id: 'server-2', enabled: false, host: '192.0.2.2', status: 'disconnected' },
  }

  const configManagers = { __proto__: null }
  const app = {
    addConfigManager(id, exporter, importer) {
      configManagers[id] = importer
    },
    config: { watchDuration() {} },
    hooks: new Hooks(),
    _redis: {},
  }
  // safe mode: xo-server must not connect to the servers during the test
  const xenServers = new XenServers(app, { safeMode: true })

  return { app, configManagers, xenServers }
}

const getStatuses = () => Object.fromEntries(Object.values(stored).map(server => [server.id, server.status]))

describe('server statuses at startup', function () {
  // `xo-server-db` and `xo-server-recover-account` only start the core, while
  // xo-server is still running and connected to the servers
  it('are kept when only the core is started', async function () {
    const { app } = createApp()

    await app.hooks.startCore()
    // the `core started` listeners are not awaited by `startCore()`
    await nextTick()

    assert.deepEqual(getStatuses(), { 'server-1': 'connected', 'server-2': 'disconnected' })
  })

  // the saved statuses are those of the previous xo-server process
  it('are reset when xo-server starts', async function () {
    const { app } = createApp()

    await app.hooks.start()

    assert.deepEqual(getStatuses(), { 'server-1': 'disconnected', 'server-2': 'disconnected' })
  })
})

describe('server statuses on config import', function () {
  // the import happens while xo-server is running: the saved statuses must
  // reflect the live connections, not the ones of the exported config
  it('are derived from the live connections', async function () {
    const { app, configManagers, xenServers } = createApp()
    await app.hooks.start()

    // server-1: connected
    xenServers._xapis['server-1'] = {}
    xenServers._serverIdsByPool['pool-1'] = 'server-1'
    // server-2: in the grace period, the connection is kept but its pool is forgotten
    xenServers._xapis['server-2'] = {}
    // server-3: connection attempt in flight
    xenServers._connectingXenServers.add('server-3')

    const connected = []
    xenServers.connectXenServer = async id => {
      connected.push(id)
    }

    await configManagers.xenServers(
      ['server-1', 'server-2', 'server-3', 'server-4'].map(id => ({ id, enabled: true, status: 'connected' }))
    )

    assert.deepEqual(getStatuses(), {
      'server-1': 'connected',
      'server-2': 'connecting',
      'server-3': 'connecting',
      'server-4': 'disconnected',
    })
    // a live server would be refused with `incorrectState`
    assert.deepEqual(connected, ['server-4'])
  })
})
