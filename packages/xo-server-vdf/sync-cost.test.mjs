// What the global sync costs on a large XO (vdf#42): with a global
// configuration, XAPI events trigger a sync pass, at most every 5 s (and
// one a minute), and each pass scans every VM XO knows. Synthetic: N pools
// of one host, M running VMs with one VIF each, the agents answering at
// once, so the numbers are XO's own work (the agents' check and publish
// add their XAPI round trips on top).
//
// `node --test` runs a small case. VDF_SYNC_BENCH=1 runs the matrix and
// prints a table: VDF_SYNC_BENCH=1 node --test sync-cost.test.mjs
// (VDF_SYNC_BENCH=100x10000,200x20000 for these sizes only). The store
// counts the bytes written, as XO's leveldb store would get them.
//
// VDF_RIGHTS_BENCH=1 additionally compares checks with and without a
// request-scoped privilege loader on 200 pools and 2,000 VMs. It requires
// a built xo-server for the real ACL models (Redis is simulated).

import { describe, test } from 'node:test'
import { strict as assert } from 'node:assert'
import { performance } from 'node:perf_hooks'

import createPlugin, { docId, publishedPolicy } from './index.mjs'

// counts what is written, as XO's leveldb store would have to
function fakeStore() {
  const data = new Map()
  return {
    written: 0,
    async has(key) {
      return data.has(key)
    },
    async get(key) {
      if (!data.has(key)) {
        throw Object.assign(new Error('not found'), { notFound: true })
      }
      return structuredClone(data.get(key))
    },
    async put(key, value) {
      this.written += JSON.stringify(value).length
      data.set(key, structuredClone(value))
    },
    async del(key) {
      data.delete(key)
    },
    async *createReadStream() {},
    async *createKeyStream() {},
  }
}

const ROLES = ['web', 'app', 'db', 'cache', 'batch', 'misc', 'misc', 'misc', 'misc', 'misc']

// XO's objects, all in one collection as xo-server keeps them: getObjects
// filters the whole collection, as XO's does
function largeXo({ pools: poolCount, vms: vmCount }) {
  const objects = new Map()
  const xapis = {}
  let publishes = 0
  for (let p = 0; p < poolCount; p++) {
    const id = `pool-${p}`
    objects.set(id, { id, type: 'pool', name_label: `Pool ${p}` })
    objects.set(`net-${p}`, { id: `net-${p}`, type: 'network', tags: [] })
    const xapi = {
      pool: {
        other_config: {},
        master: 'OpaqueRef:master',
        async update_other_config(key, value) {
          const { [key]: _, ...rest } = xapi.pool.other_config
          xapi.pool.other_config = value === null ? rest : { ...rest, [key]: value }
        },
      },
      objects: { all: {} },
      getObjectByRef: () => undefined,
      async call(method, hostRef, plugin, fn, args) {
        if (fn === 'publish') {
          publishes++
          xapi.pool.other_config = { ...xapi.pool.other_config, 'vdf:policy': args.policy }
          return JSON.stringify({ ok: true, published: true, document: docId(args.policy), warnings: [] })
        }
        return JSON.stringify({ ok: true, warnings: [] })
      },
    }
    xapis[id] = xapi
  }
  for (let v = 0; v < vmCount; v++) {
    const p = v % poolCount
    const ip = `10.${p % 256}.${Math.floor(v / 256) % 256}.${v % 256}`
    objects.set(`vm-${v}`, {
      id: `vm-${v}`,
      type: 'VM',
      name_label: `vm-${v}`,
      $pool: `pool-${p}`,
      power_state: 'Running',
      tags: [`vdf:role=${ROLES[v % ROLES.length]}`, ...(v % 3 === 0 ? ['vdf:env=prod'] : [])],
      addresses: { '0/ipv4/0': ip },
      VIFs: [`vif-${v}`],
    })
    objects.set(`vif-${v}`, {
      id: `vif-${v}`,
      type: 'VIF',
      device: '0',
      $network: `net-${p}`,
      // a third locked, as on a pool that uses locking
      lockingMode: v % 3 === 0 ? 'locked' : 'network_default',
      allowedIpv4Addresses: v % 3 === 0 ? [ip] : [],
      allowedIpv6Addresses: [],
    })
  }
  let routes = []
  const store = fakeStore()
  return {
    all: objects,
    // XAPI events: the passes are run by hand
    objects: { on() {}, removeListener() {} },
    on() {},
    removeListener() {},
    xapis,
    publishes: () => publishes,
    store,
    getStore: async () => store,
    registerRestRoutes(newRoutes) {
      routes = newRoutes
      return () => {
        routes = []
      }
    },
    getObjects: ({ filter }) => {
      const result = {}
      for (const [id, object] of objects) {
        if (object.type === filter.type) {
          result[id] = object
        }
      }
      return result
    },
    getObject(id, type) {
      const object = objects.get(id)
      if (object === undefined || (type !== undefined && object.type !== type)) {
        throw new Error('no such object')
      }
      return object
    },
    getXapi(id) {
      return xapis[id]
    },
    getXenServerIdByObject: pool => `server-${pool.id}`,
    getAllXenServers: async () => Object.keys(xapis).map(id => ({ id: `server-${id}` })),
    hasPermissions: async () => true,
    async route(method, endpoint, { params = {}, body, query = {}, user = { id: 'admin', permission: 'admin' } } = {}) {
      const route = routes.find(route => route.method === method && route.endpoint === endpoint)
      return route.callback({
        req: { params, body, query },
        res: { status: () => {} },
        restApi: { getCurrentUser: () => user },
        createAction: cb => cb(),
      })
    },
  }
}

const GLOBAL = {
  groups: {
    web: { tags: ['vdf:role=web'] },
    app: { tags: ['vdf:role=app'] },
    db: { tags: ['vdf:role=db'] },
    prod: { tags: ['vdf:env=prod'] },
    admins: { ips: ['192.0.2.10', '192.0.2.11'] },
  },
  policies: [
    {
      name: 'ssh-from-admins',
      appliedTo: 'prod',
      tier: 'securityops',
      default: 'pass',
      ingress: [{ id: 1, from: 'admins', proto: 'tcp', ports: [22] }],
    },
    { name: 'web', appliedTo: 'web', default: 'drop', ingress: [{ id: 2, from: 'any', proto: 'tcp', ports: [443] }] },
    { name: 'app', appliedTo: 'app', default: 'drop', ingress: [{ id: 3, from: 'web', proto: 'tcp', ports: [8080] }] },
    { name: 'db', appliedTo: 'db', default: 'drop', ingress: [{ id: 4, from: 'app', proto: 'tcp', ports: [5432] }] },
  ],
}

const time = async fn => {
  const start = performance.now()
  await fn()
  return performance.now() - start
}

const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]

async function measure({ pools, vms }) {
  const xo = largeXo({ pools, vms })
  const plugin = createPlugin({ xo })
  await plugin.load()
  try {
    const publish = await time(async () => {
      const { ok } = await xo.route('post', '/global/actions/publish', {
        body: { policy: JSON.stringify(GLOBAL), scope: { all: true }, revision: 0 },
      })
      assert.equal(ok, true)
    })
    await plugin.syncNow()

    // nothing changed: every pool is found in sync
    const before = xo.publishes()
    const steady = []
    for (let i = 0; i < 5; i++) {
      steady.push(await time(() => plugin.syncNow()))
    }
    assert.equal(xo.publishes(), before)

    // a VM joins a global group: its IP goes into every other pool
    xo.all.get('vm-5').tags.push('vdf:role=db')
    const writtenBefore = xo.store.written
    const changed = await time(() => plugin.syncNow())
    // and the pass that sees the writes arrive
    await plugin.syncNow()
    const storeWrites = xo.store.written - writtenBefore
    const rewritten = xo.publishes() - before
    assert.equal(rewritten, pools - 1)

    const status = await time(() => xo.route('get', '/global'))
    // The fake agent accepts any size. One escaped copy is a lower bound
    // for the agent's JSON-RPC write, before other keys and older formats.
    const policies = Object.values(xo.xapis).map(xapi => xapi.pool.other_config['vdf:policy'])
    const documentSize = Math.max(...policies.map(policy => Buffer.byteLength(policy)))
    const escaped = Math.max(...policies.map(policy => Buffer.byteLength(JSON.stringify(policy))))
    return {
      pools,
      vms,
      publish,
      steady: median(steady),
      changed,
      rewritten,
      status,
      documentSize,
      escaped,
      storeWrites,
    }
  } finally {
    plugin.unload()
  }
}

const row = r =>
  `| ${r.pools} | ${r.vms} | ${r.steady.toFixed(0)} ms | ${r.changed.toFixed(0)} ms (${r.rewritten} pools) | ${r.publish.toFixed(0)} ms | ${r.status.toFixed(0)} ms | ${(r.documentSize / 1024).toFixed(0)} KiB | ${(r.escaped / 1024).toFixed(0)} KiB | ${(r.storeWrites / 1024).toFixed(0)} KiB |`

const POLICY_ROUTE = '/pools/{id}/policy'

test('delegated reads reload privileges once per request and respect revocation', async t => {
  const { default: ReservedTags } = await import('../xo-server/src/xo-mixins/reserved-tags.mjs')
  const xo = largeXo({ pools: 10, vms: 100 })
  const plugin = createPlugin({ xo })
  await plugin.load()
  t.after(() => plugin.unload())
  await xo.route('post', '/global/actions/publish', {
    body: { policy: JSON.stringify(GLOBAL), scope: { all: true }, revision: 0 },
  })
  const guard = new ReservedTags(xo)
  const user = { id: 'delegate', permission: 'none' }
  const params = { id: 'pool-0' }
  const privileges = [{ resource: 'firewall', action: 'read', effect: 'allow', selector: 'id:pool-0' }]
  let loads = 0
  xo.getAclV2UserPrivileges = async id => {
    loads++
    return id === user.id ? privileges.slice() : []
  }
  xo.hasPermissions = async () => false
  xo.hasFirewallRight = guard.hasFirewallRight.bind(guard)
  xo.createFirewallRightChecker = guard.createFirewallRightChecker.bind(guard)
  const policy = await xo.route('get', POLICY_ROUTE, { user, params })
  assert.equal(policy.rights.read, true)
  assert.equal(policy.rights.publish, false)
  assert.equal(loads, 1)
  const status = await xo.route('get', '/global', { user })
  assert.deepEqual(
    status.pools.map(pool => pool.id),
    ['pool-0']
  )
  assert.equal(loads, 2)
  await xo.route('get', '/unenforced', { user })
  assert.equal(loads, 3)
  privileges.length = 0
  assert.ok((await xo.route('get', POLICY_ROUTE, { user, params })).error)
  assert.equal(loads, 4)
  assert.deepEqual((await xo.route('get', '/global', { user })).pools, [])
  assert.equal(loads, 5)
  xo.hasPermissions = async () => true
  assert.equal((await xo.route('get', POLICY_ROUTE, { user, params })).rights.publish, true)
  assert.equal(loads, 5)
})

describe('global sync cost (vdf#42)', () => {
  test('a policy read again in a pool lock is reused only while its text and key still match', () => {
    const config = { 'vdf:policy': JSON.stringify(GLOBAL) }
    const previous = publishedPolicy(config)
    assert.equal(publishedPolicy(config, previous), previous)
    config['vdf:policy'] = 'invalid'
    assert.ok(publishedPolicy(config, previous).parseError)
    config['vdf:policy'] = '{}'
    assert.deepEqual(publishedPolicy(config, previous).document, {})
    delete config['vdf:policy']
    assert.equal(publishedPolicy(config, previous).document, null)
  })

  test('one lookup per type per request or sync pass, regardless of pool count', async () => {
    const xo = largeXo({ pools: 10, vms: 100 })
    const plugin = createPlugin({ xo })
    await plugin.load()
    try {
      await xo.route('post', '/global/actions/publish', {
        body: { policy: JSON.stringify(GLOBAL), scope: { all: true }, revision: 0 },
      })
      const index = new Map()
      for (const object of xo.all.values()) {
        if (!index.has(object.type)) {
          index.set(object.type, {})
        }
        index.get(object.type)[object.id] = object
      }
      const reads = []
      xo.getObjects = () => assert.fail('unexpected scan of all objects')
      xo.getObjectsByType = type => {
        reads.push(type)
        return index.get(type) // no hosts
      }
      const status = await xo.route('get', '/global')
      assert.equal(status.pools.length, 10)
      assert.equal(status.members.web.length, 10)
      assert.deepEqual(reads.splice(0).sort(), ['VM', 'pool'])
      assert.deepEqual(await xo.route('get', '/unenforced'), { pools: [] })
      assert.deepEqual(reads.splice(0).sort(), ['VM', 'host', 'pool'])
      await plugin.syncNow()
      assert.deepEqual(reads.sort(), ['VM', 'pool'])
    } finally {
      plugin.unload()
    }
  })

  test('a pass on 20 pools and 2,000 VMs', async t => {
    const result = await measure({ pools: 20, vms: 2000 })
    t.diagnostic(row(result))
  })

  test('the matrix (VDF_SYNC_BENCH=1)', { skip: process.env.VDF_SYNC_BENCH === undefined }, async t => {
    const lines = [
      '| pools | running VMs | pass, nothing changed | pass, a VM joins a group | global publish | GET /global | pool document | escaped once | store written (that change) |',
      '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ]
    // VDF_SYNC_BENCH=100x10000,200x20000: these sizes only
    const sizes = /x/.test(process.env.VDF_SYNC_BENCH)
      ? process.env.VDF_SYNC_BENCH.split(',').map(size => {
          const [pools, vms] = size.split('x').map(Number)
          return { pools, vms }
        })
      : [
          { pools: 10, vms: 1000 },
          { pools: 50, vms: 5000 },
          { pools: 100, vms: 10000 },
          { pools: 200, vms: 20000 },
          { pools: 200, vms: 50000 },
        ]
    for (const size of sizes) {
      lines.push(row(await measure(size)))
    }
    t.diagnostic('\n' + lines.join('\n'))
  })
})

// Compare both XO interfaces against the same pools, roles and groups.
// Wall time spent in at least one check counts once even on GET policy,
// where five actions are checked concurrently.
test('delegated read cost', { skip: process.env.VDF_RIGHTS_BENCH !== '1' }, async t => {
  const { default: AclsV2 } = await import('../xo-server/dist/xo-mixins/acls-v2/index.mjs')
  const { createApp } = await import('../xo-server/src/xo-mixins/acls-v2/_firewall-rights-fixture.mjs')
  const pools = 200
  const xo = largeXo({ pools, vms: 2000 })
  const plugin = createPlugin({ xo })
  await plugin.load()
  t.after(() => plugin.unload())
  await xo.route('post', '/global/actions/publish', {
    body: { policy: JSON.stringify(GLOBAL), scope: { all: true }, revision: 0 },
  })
  const lines = [
    '| assignment | GET | loader | privilege loads | role reads | checks | rest of request |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ]
  for (const assignment of ['direct', 'two groups', 'one pool', 'legacy ACL']) {
    const { app, acl, user, createRole, tags } = createApp(AclsV2)
    app.getObject = xo.getObject
    const legacy = assignment === 'legacy ACL'
    const groups = assignment === 'two groups'
    const partial = assignment === 'one pool'
    if (legacy) {
      app.hasPermissions = async () => true
    } else {
      const reader = await createRole('Reader', 'read', 'allow', partial ? 'id:pool-0' : 'type:pool')
      if (groups) {
        const responder = await createRole('Responder', 'quarantine:add', 'allow', 'type:pool')
        await acl.addAclV2GroupRole('soc', reader.id)
        await acl.addAclV2GroupRole('responders', responder.id)
        user.groups = ['soc', 'responders']
      } else {
        await acl.addAclV2UserRole(user.id, reader.id)
      }
    }

    let loads, roles, checks, start
    const getRole = acl.getAclV2Role.bind(acl)
    acl.getAclV2Role = (...args) => {
      roles++
      return getRole(...args)
    }
    app.getAclV2UserPrivileges = id => {
      loads++
      return acl.getAclV2UserPrivileges(id)
    }
    let pending = 0
    const timed =
      check =>
      async (...args) => {
        if (pending++ === 0) {
          start = performance.now()
        }
        try {
          return await check(...args)
        } finally {
          if (--pending === 0) {
            checks += performance.now() - start
          }
        }
      }
    xo.hasFirewallRight = timed(tags.hasFirewallRight.bind(tags))
    for (const path of [POLICY_ROUTE, '/global']) {
      const policy = path === POLICY_ROUTE
      for (const shared of [false, true]) {
        xo.createFirewallRightChecker = shared ? user => timed(tags.createFirewallRightChecker(user)) : undefined
        const timings = []
        for (let i = 0; i < 4; i++) {
          checks = loads = roles = 0
          const before = performance.now()
          const response = await xo.route('get', path, { user, params: { id: 'pool-0' } })
          const rest = performance.now() - before - checks
          if (policy) {
            assert.equal(response.rights.read, true)
            assert.equal(response.rights['quarantine:add'], groups || legacy)
          } else {
            assert.equal(response.pools.length, partial ? 1 : pools)
          }
          assert.equal(loads, legacy ? 0 : shared ? 1 : policy ? 6 : pools)
          assert.equal(roles, loads * (groups ? 2 : 1))
          if (i !== 0) {
            timings.push({ checks, rest })
          }
        }
        const ms = key => median(timings.map(row => row[key])).toFixed(2) + ' ms'
        lines.push(
          `| ${assignment} | ${policy ? 'policy' : 'global'} | ${shared ? 'request' : 'action'} | ${loads} | ${roles} | ${ms('checks')} | ${ms('rest')} |`
        )
      }
    }
  }
  t.diagnostic('\n' + lines.join('\n'))
})
