import { describe, test } from 'node:test'
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { EventEmitter } from 'node:events'

import Ajv from 'ajv'

import createPlugin, {
  docId,
  importStore,
  mergeMonitor,
  mergeUnchecked,
  publicationId,
  publishedPolicy,
} from './index.mjs'

const POOL = 'pool-1'
const STRICT_ADMISSION = '/pools/{id}/networks/{network}/strict_admission'
const SET_QUARANTINE = '/pools/{id}/actions/set_quarantine'
const QUARANTINE_TAG = 'vdf:quarantine'

// XO's store (subleveldown over level-party): JSON values, notFound errors
function fakeStore(initial = {}) {
  const data = new Map(Object.entries(structuredClone(initial)))
  return {
    data,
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
      data.set(key, structuredClone(value))
    },
    async del(key) {
      data.delete(key)
    },
    async *createReadStream() {
      for (const [key, value] of [...data.entries()].sort()) {
        yield { key, value: structuredClone(value) }
      }
    },
    async *createKeyStream() {
      yield* [...data.keys()].sort()
    },
  }
}

const ADMIN = { id: 'admin', email: 'admin@example.org', permission: 'admin' }

// pools of one host each, whose agent writes what it's asked to publish;
// `vms` are XO's VM objects, `acls` [userId, poolId, permission] entries
// (legacy ACLs), `privileges` [userId, poolId, action] entries (RBAC
// `firewall` privileges on a pool: `*` and `quarantine` cover their actions)
// `agent.beforePublish(poolId)` runs before a publish lands (to interleave
// another write), `agent.refuse` lists pools whose agent refuses publishes,
// `agent.lacking` gives per pool the hosts whose agent lacks what any
// document needs (vdf#2): refused unless forced.
// `lag` (ms, or a function giving each write's): XO's cached pool record
// changes that long after a write returns, as XAPI's events bring it
// (vdf#32); none by default.
function fakeXo({
  store = fakeStore(),
  otherConfig = {},
  pools = { [POOL]: { otherConfig } },
  vms = [],
  vifs = {},
  hosts = {},
  networks = {},
  acls = [],
  privileges = [],
  users = [ADMIN],
  agent = {},
  lag,
  vifFault,
  allocFault,
} = {}) {
  const later = fn => (lag === undefined ? fn() : setTimeout(fn, typeof lag === 'function' ? lag() : lag))
  // one unlocked VIF per VM, device 0, unless it lists its own: agents
  // count no address the guest reports for a device with no VIF; `vifs`
  // sets fields of some (by id)
  const vifObjects = {}
  for (const vm of vms) {
    vm.VIFs ??= [`${vm.id}/vif0`]
    for (const id of vm.VIFs) {
      vifObjects[id] ??= {
        id,
        type: 'VIF',
        device: '0',
        lockingMode: 'network_default',
        allowedIpv4Addresses: [],
        allowedIpv6Addresses: [],
        other_config: {},
        $VM: vm.id,
        $pool: vm.$pool,
        $network: 'net-0',
        _xapiRef: `OpaqueRef:${id}`,
        ...vifs[id],
      }
    }
  }
  // `hosts`: id → { $pool, name_label, otherConfig, power_state }
  const hostObjects = Object.fromEntries(
    Object.entries(hosts).map(([id, host]) => [
      id,
      {
        id,
        type: 'host',
        name_label: id,
        power_state: 'Running',
        enabled: true,
        otherConfig: {},
        _xapiRef: `OpaqueRef:${id}`,
        ...host,
      },
    ])
  )
  // `networks`: id → { defaultIsLocked, tags }
  const networkObjects = Object.fromEntries(
    Object.entries(networks).map(([id, network]) => [id, { id, type: 'network', tags: [], ...network }])
  )
  for (const vif of Object.values(vifObjects)) {
    const id = vif.$network
    networkObjects[id] = {
      id,
      type: 'network',
      tags: [],
      $pool: vif.$pool,
      _xapiRef: `OpaqueRef:${id}`,
      ...networkObjects[id],
    }
  }
  // XAPI's VIF records, what XO's objects show once XAPI's events come back
  // (xo.vifEvents = false: they don't, XO's object stays as it was)
  const xapiVifs = Object.fromEntries(
    Object.values(vifObjects).map(vif => [
      vif._xapiRef,
      {
        uuid: vif.id,
        network: networkObjects[vif.$network]._xapiRef,
        locking_mode: vif.lockingMode,
        ipv4_allowed: [...vif.allowedIpv4Addresses],
        ipv6_allowed: [...vif.allowedIpv6Addresses],
        other_config: { ...vif.other_config },
        vif,
      },
    ])
  )
  // what the plugin does to VIFs; `vifFault(method, args)` may return an
  // error XAPI answers with instead
  async function vifCall(method, ref, ...args) {
    const record = xapiVifs[ref]
    if (record === undefined) {
      throw Object.assign(new Error(`HANDLE_INVALID(VIF, ${ref})`), { code: 'HANDLE_INVALID' })
    }
    // a call takes a while: concurrent requests interleave
    await new Promise(resolve => setImmediate(resolve))
    const fault = vifFault?.(method, args)
    if (fault !== undefined) {
      throw fault
    }
    if (method === 'VIF.get_record') {
      const { vif: _, ...fields } = record
      return structuredClone(fields)
    }
    if (method === 'VIF.set_ipv4_allowed') {
      record.ipv4_allowed = args[0]
    } else if (method === 'VIF.set_ipv6_allowed') {
      record.ipv6_allowed = args[0]
    } else if (method === 'VIF.add_to_other_config') {
      if (record.other_config[args[0]] !== undefined) {
        throw Object.assign(new Error(`MAP_DUPLICATE_KEY(VIF, other_config, ${ref}, ${args[0]})`), {
          code: 'MAP_DUPLICATE_KEY',
        })
      }
      record.other_config = { ...record.other_config, [args[0]]: args[1] }
    } else if (method === 'VIF.remove_from_other_config') {
      const { [args[0]]: _, ...rest } = record.other_config
      record.other_config = rest
    } else {
      throw new Error(`unexpected ${method}`)
    }
    if (xo.vifEvents !== false) {
      later(() =>
        Object.assign(record.vif, {
          lockingMode: record.locking_mode,
          allowedIpv4Addresses: record.ipv4_allowed,
          allowedIpv6Addresses: record.ipv6_allowed,
          other_config: record.other_config,
        })
      )
    }
    return ''
  }
  // The tag state in XAPI is authoritative even when the XO VM object
  // has not caught up yet.
  const vmTags = new Map(vms.map(vm => [vm.id, [...(vm.tags ?? [])]]))
  const calls = []
  const poolObjects = {}
  const xapis = {}
  const servers = new Set()
  for (const [id, { otherConfig = {} }] of Object.entries(pools)) {
    poolObjects[id] = { id, type: 'pool', name_label: `Pool ${id}` }
    servers.add(`server-${id}`)
    const xapi = {
      pool: {
        uuid: id,
        other_config: { ...otherConfig },
        master: 'OpaqueRef:master',
        $ref: `OpaqueRef:${id}`,
        async update_other_config(key, value) {
          later(() => {
            const { [key]: _, ...rest } = xapi.pool.other_config
            xapi.pool.other_config = value === null ? rest : { ...rest, [key]: value }
          })
        },
      },
      objects: { all: {} },
      getObjectByRef: () => undefined,
      async call(method, hostRef, plugin, fn, args) {
        if (method.startsWith('pool.')) {
          assert.equal(hostRef, xapi.pool.$ref)
          calls.push({ pool: id, method, args: [hostRef, plugin] })
          if (method === 'pool.get_other_config') {
            return { ...xapi.pool.other_config }
          }
          if (method === 'pool.set_other_config') {
            xapi.pool.other_config = { ...plugin }
            return ''
          }
          assert.equal(method, 'pool.remove_from_other_config')
          delete xapi.pool.other_config[plugin]
          return ''
        }
        // vdf#41: `agent.sdn`: the pools with an SDN controller registered
        if (method === 'SDN_controller.get_all') {
          return agent.sdn?.includes(id) ? ['OpaqueRef:sdn'] : []
        }
        // the hosts a VM could start on: `agent.possibleHosts` (VM ref →
        // host refs), every host of the pool by default; `agent.possibleHosts`
        // false: XAPI fails
        if (method === 'VM.get_possible_hosts') {
          calls.push({ pool: id, method, args: [hostRef] })
          if (agent.possibleHosts === false) {
            throw new Error('XAPI is down')
          }
          return (
            agent.possibleHosts?.[hostRef] ??
            Object.values(hostObjects)
              .filter(host => host.$pool === id)
              .map(host => host._xapiRef)
          )
        }
        if (['VM.get_tags', 'VM.add_tags', 'VM.remove_tags'].includes(method)) {
          const vm = vms.find(vm => vm.$pool === id && vm._xapiRef === hostRef)
          assert.ok(vm)
          calls.push({ pool: id, method, args: [hostRef, plugin] })
          const tags = vmTags.get(vm.id)
          if (method === 'VM.get_tags') {
            return [...tags]
          }
          if (xo.writeError) {
            throw xo.writeError
          }
          vmTags.set(vm.id, method === 'VM.add_tags' ? [...tags, plugin] : tags.filter(tag => tag !== plugin))
          return ''
        }
        if (method === 'network.get_record' || method === 'VIF.get_all_records') {
          const records = Object.values(xapiVifs).filter(({ vif }) => vif.$pool === id)
          if (method === 'network.get_record') {
            const network = Object.values(networkObjects).find(n => n.$pool === id && n._xapiRef === hostRef)
            return {
              uuid: network.id,
              VIFs: records.filter(({ vif }) => vif.$network === network.id).map(({ vif }) => vif._xapiRef),
            }
          }
          return Object.fromEntries(
            records.map(({ vif, locking_mode }) => [
              vif._xapiRef,
              { uuid: vif.id, network: networkObjects[vif.$network]._xapiRef, locking_mode },
            ])
          )
        }
        if (method.startsWith('VIF.')) {
          calls.push({ pool: id, method, args: [hostRef, plugin, fn].filter(arg => arg !== undefined) })
          return vifCall(method, hostRef, plugin, fn)
        }
        calls.push({ pool: id, fn, args })
        // hosts whose agent lacks what the document needs (vdf#2)
        const lacking = agent.lacking?.[id] ?? []
        const refused = lacking.length > 0 ? `refused: ${lacking.map(host => host.host).join(', ')}` : undefined
        if (fn === 'publish') {
          await agent.beforePublish?.(id)
          if (agent.refuse?.includes(id)) {
            return JSON.stringify({ ok: false, published: false, error: 'refused by the agent', warnings: [] })
          }
          if (refused !== undefined && args.force !== 'true') {
            return JSON.stringify({
              ok: true,
              published: false,
              refused,
              lacking,
              document: docId(args.policy),
              warnings: [],
            })
          }
          const keys = { 'vdf:policy': args.policy }
          if (agent.mixed) {
            keys['vdf:policy.v2'] = args.policy
            keys['vdf:policy.v2.base'] = createHash('sha256').update(args.policy).digest('hex').slice(0, 16)
          }
          later(() => (xapi.pool.other_config = { ...xapi.pool.other_config, ...keys }))
          return JSON.stringify({
            ok: true,
            published: true,
            document: docId(args.policy),
            warnings: [],
            lacking,
            ...(refused === undefined ? {} : { forced: true }),
          })
        }
        return JSON.stringify({ ok: true, warnings: [], lacking, ...(refused === undefined ? {} : { refused }) })
      },
    }
    xapis[id] = xapi
  }
  const configManagers = {}
  let routes = []
  const xo = {
    calls,
    vmTags,
    notes: new Set(),
    async checkTagsChange(user, vm, change) {
      const add = change.added !== undefined
      assert.deepEqual(change, add ? { added: [QUARANTINE_TAG] } : { removed: [QUARANTINE_TAG] })
      if (!(await xo.hasFirewallRight(user, vm.$pool, add ? 'quarantine:add' : 'quarantine:remove'))) {
        throw new Error('forbidden operation')
      }
      const note = { actor: user.id, vm: vm.id, change }
      if (vm.tags.includes(QUARANTINE_TAG) !== add) {
        xo.notes.add(note)
      }
      return () => xo.notes.delete(note)
    },
    vifs: vifObjects,
    // XAPI's VIF records, by VIF id
    xapiVif: id => xapiVifs[vifObjects[id]._xapiRef],
    hosts: hostObjects,
    // XO's IP pools: what the plugin allocated and released, by VIF
    allocations: [],
    async allocIpAddresses(vifId, add, remove) {
      const fault = allocFault?.(vifId, add, remove)
      if (fault !== undefined) {
        throw fault
      }
      xo.allocations.push([vifId, add, remove])
    },
    xapi: xapis[Object.keys(pools)[0]],
    xapis,
    store,
    configManagers,
    // XO loses the pool: its objects go, its server stays
    disconnect(poolId) {
      delete poolObjects[poolId]
      delete xapis[poolId]
    },
    removeServer(poolId) {
      servers.delete(`server-${poolId}`)
    },
    getStore: async () => store,
    // the routes registered now, as the REST API would list them
    get routes() {
      return routes
    },
    registerRestRoutes(newRoutes) {
      routes = newRoutes
      return () => {
        routes = []
      }
    },
    // xo-server's placement guards: what the plugin registered
    placementGuards: new Set(),
    registerPlacementGuard(guard) {
      xo.placementGuards.add(guard)
      return () => xo.placementGuards.delete(guard)
    },
    addConfigManager(id, exporter, importer) {
      configManagers[id] = { exporter, importer }
    },
    objects: { on() {}, removeListener() {} },
    // XO's app events: xo-server's reserved-tags mixin emits tag changes
    events: new EventEmitter(),
    emit(...args) {
      return xo.events.emit(...args)
    },
    on(event, listener) {
      xo.events.on(event, listener)
    },
    removeListener(event, listener) {
      xo.events.removeListener(event, listener)
    },
    getObjects: ({ filter }) =>
      filter.type === 'pool'
        ? { ...poolObjects }
        : filter.type === 'VM'
          ? Object.fromEntries(vms.filter(vm => poolObjects[vm.$pool] !== undefined).map(vm => [vm.id, vm]))
          : filter.type === 'host'
            ? { ...hostObjects }
            : {},
    getObject(id, type) {
      const object =
        type === 'VIF'
          ? vifObjects[id]
          : type === 'host'
            ? hostObjects[id]
            : type === 'VM'
              ? vms.find(vm => vm.id === id)
              : type === 'network'
                ? networkObjects[id]
                : poolObjects[id]
      if (object === undefined) {
        throw new Error('no such object')
      }
      return object
    },
    getXapi(id) {
      if (xapis[id] === undefined) {
        throw new Error('no such object')
      }
      return xapis[id]
    },
    // XO's users (getUser throws no such object for an unknown id)
    async getUser(id) {
      const user = users.find(user => user.id === id)
      if (user === undefined) {
        throw new Error('no such object')
      }
      return user
    },
    getXenServerIdByObject: pool => `server-${pool.id}`,
    getAllXenServers: async () => [...servers].map(id => ({ id })),
    hasPermissions: async (userId, permissions) =>
      permissions.every(([objectId, permission]) =>
        acls.some(acl => acl[0] === userId && acl[1] === objectId && acl[2] === permission)
      ),
    // xo-server's decision (reserved-tags mixin): an administrator or no
    // user (xo-server's own work), the legacy ACL that counts as the action
    // (view for read, administrate for all), or an RBAC privilege; the
    // [userId, poolId, action] asked, in order; throws no such object for a
    // pool XO doesn't know, as XO core does for other users
    firewallRightsAsked: [],
    async hasFirewallRight(user, poolId, action) {
      xo.firewallRightsAsked.push([user?.id, poolId, action])
      if (user === undefined || user.permission === 'admin') {
        return true
      }
      if (poolObjects[poolId] === undefined) {
        throw new Error('no such object')
      }
      const legacy = action === 'read' ? 'view' : 'administrate'
      const covers = granted => granted === '*' || granted === action || action.startsWith(`${granted}:`)
      return (
        acls.some(
          ([u, p, permission]) => u === user.id && p === poolId && [legacy, 'administrate'].includes(permission)
        ) || privileges.some(([u, p, granted]) => u === user.id && p === poolId && covers(granted))
      )
    },
    async route(method, endpoint, { params = {}, body, query = {}, user = ADMIN } = {}) {
      const route = routes.find(route => route.method === method && route.endpoint === endpoint)
      assert.ok(route, `${method} ${endpoint}`)
      const res = {
        statusCode: 200,
        setHeader() {},
        status(code) {
          this.statusCode = code
          return this
        },
      }
      const result = await route.callback({
        req: { params, body, query },
        res,
        restApi: { getCurrentUser: () => user },
        createAction: cb => cb(),
      })
      return { result, status: res.statusCode }
    },
  }
  return xo
}

async function loaded(xo) {
  const plugin = createPlugin({ xo })
  await plugin.load()
  return plugin
}

const document = (rulePort = 22) => ({
  groups: { web: { tags: ['vdf:role=web'] } },
  policies: [
    {
      name: 'web',
      appliedTo: 'web',
      default: 'drop',
      ingress: [{ id: 1, from: 'any', proto: 'tcp', ports: [rulePort] }],
    },
  ],
})

const text = doc => JSON.stringify(doc, null, 2)

// vdf#42: installed is not enabled, and unloading removes everything
describe('tech preview', () => {
  test('stays unloaded until an administrator opts in', () => {
    // where xo-server's registerPlugin looks for it
    const validate = new Ajv().compile(createPlugin.configurationSchema)
    // xo-server tries an empty configuration first: it must fail
    assert.equal(validate({}), false)
    assert.equal(validate({ enableTechPreview: false }), false)
    assert.equal(validate({ enableTechPreview: true }), true)
  })

  test('answers on /info while loaded, nothing once unloaded', async () => {
    const xo = fakeXo()
    const plugin = await loaded(xo)
    assert.deepEqual((await xo.route('get', '/info', { user: { id: 'user', permission: 'none' } })).result, {
      techPreview: true,
      supportsSetQuarantine: true,
      supportsSharedDrafts: true,
    })
    plugin.unload()
    await assert.rejects(xo.route('get', '/info'))
    await assert.rejects(xo.route('post', SET_QUARANTINE))
  })
})

// the newest key whose base matches, as agents pick it (agent/inventory.go)
describe('publishedPolicy', () => {
  // bases computed by the agent's v3Base, v4Base and v5Base for these values
  const oc = {
    'vdf:policy': 'v1doc',
    'vdf:policy.v2': 'v2doc',
    'vdf:policy.v3': 'v3doc',
    'vdf:policy.v3.base': '372830f99f0a70fb',
    'vdf:policy.v4': '{"policies":[]}',
    'vdf:policy.v4.base': '982287995cc30ab0',
  }
  const withV5 = {
    ...oc,
    'vdf:policy.v5': '{"policies":[],"version":5}',
    'vdf:policy.v5.base': '770a770ef447f88c',
  }

  test('a v4 document with its base comes first', () => {
    const published = publishedPolicy(oc)
    assert.equal(published.key, 'vdf:policy.v4')
    assert.deepEqual(published.document, { policies: [] })
  })

  test('a v4 document whose base no longer matches loses to v3', () => {
    // v3 published since by an agent before monitor mode: v3 is the newer intent
    assert.equal(publishedPolicy({ ...oc, 'vdf:policy.v3': 'v3new' }).key, 'vdf:policy.v3')
    assert.equal(publishedPolicy({ ...oc, 'vdf:policy.v4.base': 'stale' }).key, 'vdf:policy.v3')
  })

  test('a v6 document (egress) with its base comes first', () => {
    const withV6 = {
      ...withV5,
      'vdf:policy.v6': '{"policies":[],"version":6}',
      'vdf:policy.v6.base': '663d3b4c292f2300',
    }
    assert.equal(publishedPolicy(withV6).key, 'vdf:policy.v6')
    // v5 published since by an agent before egress
    assert.equal(publishedPolicy({ ...withV6, 'vdf:policy.v5': 'v5new' }).key, 'vdf:policy.v5')
  })

  test('a v8 document (a group on networks alone) with its base comes first', () => {
    const withV8 = {
      ...withV5,
      'vdf:policy.v6': '{"policies":[],"version":6}',
      'vdf:policy.v6.base': '663d3b4c292f2300',
      'vdf:policy.v7': '{"policies":[],"version":7}',
      'vdf:policy.v7.base': '9e6d0a9d271a0803',
      'vdf:policy.v8': '{"policies":[],"version":8}',
      'vdf:policy.v8.base': 'a10082694aa824f2',
    }
    assert.equal(publishedPolicy(withV8).key, 'vdf:policy.v8')
    // v7 published since by an agent before groups on networks alone
    assert.equal(publishedPolicy({ ...withV8, 'vdf:policy.v7': 'v7new' }).key, 'vdf:policy.v7')
  })

  test('a v9 document (declared services) with its base comes first', () => {
    const withV9 = {
      ...withV5,
      'vdf:policy.v6': '{"policies":[],"version":6}',
      'vdf:policy.v6.base': '663d3b4c292f2300',
      'vdf:policy.v7': '{"policies":[],"version":7}',
      'vdf:policy.v7.base': '9e6d0a9d271a0803',
      'vdf:policy.v8': '{"policies":[],"version":8}',
      'vdf:policy.v8.base': 'a10082694aa824f2',
      'vdf:policy.v9': '{"policies":[],"version":9}',
      'vdf:policy.v9.base': '283a3a825ee8293f',
    }
    assert.equal(publishedPolicy(withV9).key, 'vdf:policy.v9')
    // v8 published since by an agent before declared services
    assert.equal(publishedPolicy({ ...withV9, 'vdf:policy.v8': 'v8new' }).key, 'vdf:policy.v8')
  })

  test('a v5 document (port ranges) with its base comes first', () => {
    assert.equal(publishedPolicy(withV5).key, 'vdf:policy.v5')
    // v4 published since by an agent before port ranges
    assert.equal(publishedPolicy({ ...withV5, 'vdf:policy.v4': '{"policies":[{}]}' }).key, 'vdf:policy.v4')
    assert.equal(publishedPolicy({ ...withV5, 'vdf:policy.v5.base': 'stale' }).key, 'vdf:policy.v4')
  })
})

describe('mergeMonitor', () => {
  const entry = fields => ({
    src: '10.0.0.7',
    vm: 'vm-db',
    vmName: 'db',
    proto: 'tcp',
    port: 22,
    policy: 'db-strict',
    tier: 'application',
    rule: 2,
    ...fields,
  })

  test('a VM that moved: one entry, counts added, first and last over hosts', () => {
    const merged = mergeMonitor([
      {
        host: 'h1',
        entries: [entry({ count: 3, first: '2026-10-24T08:00:00Z', last: '2026-10-24T09:00:00Z', vmName: 'db-old' })],
      },
      {
        host: 'h2',
        entries: [entry({ count: 2, first: '2026-10-24T09:30:00Z', last: '2026-10-24T10:00:00Z', expired: true })],
      },
      { host: 'h3', error: 'host is not live' },
    ])
    assert.equal(merged.length, 1)
    assert.deepEqual(
      {
        count: merged[0].count,
        first: merged[0].first,
        last: merged[0].last,
        vmName: merged[0].vmName,
        hosts: merged[0].hosts,
        expired: merged[0].expired,
      },
      {
        count: 5,
        first: '2026-10-24T08:00:00Z',
        last: '2026-10-24T10:00:00Z',
        vmName: 'db',
        hosts: ['h1', 'h2'],
        expired: false,
      }
    )
  })

  test('interfaces and egress destinations stay apart (vdf#36, vdf#53)', () => {
    const at = { count: 1, first: 'a', last: '2026-10-24T09:00:00Z' }
    const merged = mergeMonitor([
      {
        host: 'h1',
        entries: [
          entry({ ...at, vif: 'vif-0' }),
          entry({ ...at, vif: 'vif-1' }),
          entry({ ...at, egress: true, dst: '192.0.2.1' }),
          entry({ ...at, egress: true, dst: '192.0.2.2' }),
        ],
      },
    ])
    assert.equal(merged.length, 4)
  })

  // vdf#86: what the policy alone would drop, once the enforced policies of
  // its tier no longer apply, is its own entry
  test('an alone entry stays apart from the same flow, its shadowedBy the newest', () => {
    const at = (last, fields = {}) => entry({ count: 1, first: last, last, ...fields })
    const merged = mergeMonitor([
      {
        host: 'h1',
        entries: [
          at('2026-10-24T09:00:00Z'),
          at('2026-10-24T09:00:00Z', { alone: true, shadowedBy: ['web'], expired: true }),
        ],
      },
      { host: 'h2', entries: [at('2026-10-24T10:00:00Z', { alone: true, shadowedBy: ['web', 'api'] })] },
      { host: 'h3', entries: [at('2026-10-24T08:00:00Z', { alone: true, shadowedBy: ['old'] })] },
    ])
    assert.equal(merged.length, 2)
    const alone = merged.find(e => e.alone)
    assert.deepEqual(
      [alone.count, alone.hosts, alone.shadowedBy, alone.expired],
      [3, ['h1', 'h2', 'h3'], ['web', 'api'], false]
    )
    const now = merged.find(e => !e.alone)
    assert.deepEqual([now.count, now.shadowedBy], [1, undefined])
  })

  // an agent since 8767985: one isolated pass per shadowed tier
  test('alone entries of different shadowed tiers stay apart', () => {
    const at = fields => entry({ count: 1, first: 'a', last: '2026-10-24T09:00:00Z', alone: true, ...fields })
    const merged = mergeMonitor([
      {
        host: 'h1',
        entries: [
          at({ shadowedTier: 'application', shadowedBy: ['web'] }),
          at({ shadowedTier: 'securityops', shadowedBy: ['e25'] }),
          // an agent before shadowedTier (d813d4d)
          at({ shadowedBy: ['web'] }),
        ],
      },
      { host: 'h2', entries: [at({ shadowedTier: 'application', shadowedBy: ['web'] })] },
    ])
    assert.deepEqual(
      merged.map(e => [e.shadowedTier, e.count]),
      [
        ['application', 2],
        ['securityops', 1],
        [undefined, 1],
      ]
    )
  })

  test('distinct flows stay apart, most recently seen first', () => {
    const merged = mergeMonitor([
      {
        host: 'h1',
        entries: [
          entry({ count: 1, first: 'a', last: '2026-10-24T09:00:00Z' }),
          entry({ port: 9100, rule: 0, count: 1, first: 'a', last: '2026-10-24T10:00:00Z' }),
        ],
      },
    ])
    assert.deepEqual(
      merged.map(e => e.port),
      [9100, 22]
    )
  })
})

// vdf#86: the shadowed tiers past an agent's cap of tier visits, without
// an isolated pass
describe('mergeUnchecked', () => {
  const item = fields => ({
    policy: 'cache',
    vm: 'vm-1',
    vmName: 'app-1',
    vif: 'vif-1',
    tier: 'platform',
    shadowedBy: ['web'],
    ...fields,
  })

  test('concatenated across hosts, once per policy, VIF, direction and tier', () => {
    const merged = mergeUnchecked([
      { host: 'h1', unchecked: [item(), item({ egress: true }), item({ tier: 'baseline' })] },
      // the VM moved: the same tiers on another host
      { host: 'h2', unchecked: [item(), item({ vif: 'vif-2' }), item({ policy: 'db' })] },
      // older agents, a host down
      { host: 'h3' },
      { host: 'h4', error: 'host is not live' },
      { host: 'h5', unchecked: 'not a list' },
    ])
    assert.deepEqual(
      merged.map(u => [u.policy, u.vif, u.egress === true, u.tier]),
      [
        ['cache', 'vif-1', false, 'platform'],
        ['cache', 'vif-1', true, 'platform'],
        ['cache', 'vif-1', false, 'baseline'],
        ['cache', 'vif-2', false, 'platform'],
        ['db', 'vif-1', false, 'platform'],
      ]
    )
    assert.deepEqual(mergeUnchecked([{ host: 'h1' }]), [])
  })
})

describe('pool publish', () => {
  test('only readers see live static peer warnings on both check and publish', async t => {
    const publisher = { id: 'publisher', permission: 'none' }
    const xo = fakeXo({
      vms: [
        {
          id: 'vm-1',
          name_label: 'web',
          $pool: POOL,
          $container: 'h',
          power_state: 'Running',
          tags: ['vdf:role=web'],
          addresses: { '0/ipv4/0': '10.0.0.5' },
        },
      ],
      hosts: { h: { $pool: POOL } },
      networks: { 'net-0': { $pool: POOL } },
      privileges: [[publisher.id, POOL, 'publish']],
    })
    const plugin = await loaded(xo)
    t.after(() => plugin.unload())
    const doc = document()
    doc.groups.gateway = { ips: ['10.0.0.1'] }
    doc.policies[0].ingress[0].from = 'gateway'
    for (const action of ['check_policy', 'publish_policy']) {
      for (const user of [ADMIN, publisher]) {
        const { result } = await xo.route('post', '/pools/{id}/actions/' + action, {
          user,
          params: { id: POOL },
          body: { policy: text(doc) },
        })
        assert.equal(result.ok, true, result.error)
        if (action === 'publish_policy') assert.equal(result.published, true)
        assert.deepEqual(result.staticPeerRisks, user === ADMIN ? [{ policy: 'web', peer: 'gateway' }] : undefined)
      }
    }
  })

  test('refused, nothing written, when the pool changed since the edit started', async () => {
    const xo = fakeXo({ otherConfig: { 'vdf:policy': text(document(22)) } })
    const plugin = await loaded(xo)
    try {
      const before = { ...xo.xapi.pool.other_config }

      const { result } = await xo.route('post', '/pools/{id}/actions/publish_policy', {
        params: { id: POOL },
        body: { policy: text(document(80)), expectedDocId: 'stale0000000' },
      })

      assert.equal(result.published, false)
      assert.equal(result.conflict, true)
      assert.equal(result.docId, publishedPolicy(before).docId)
      assert.deepEqual(xo.xapi.pool.other_config, before)
      assert.equal(
        xo.calls.some(call => call.fn === 'publish'),
        false
      )
      assert.deepEqual((await xo.route('get', '/pools/{id}/history', { params: { id: POOL } })).result.entries, [])
    } finally {
      plugin.unload()
    }
  })

  // group tags must start with vdf: (XO core keeps that namespace to administrators)
  test('a group on a tag not starting with vdf: is refused, naming it; an old document is still read', async () => {
    const old = { ...document(), groups: { web: { tags: ['web'] } } }
    const xo = fakeXo({ otherConfig: { 'vdf:policy': text(old) } })
    const plugin = await loaded(xo)
    try {
      const publish = groups =>
        xo.route('post', '/pools/{id}/actions/publish_policy', {
          params: { id: POOL },
          body: {
            policy: text({ ...document(), groups }),
            expectedDocId: publishedPolicy(xo.xapi.pool.other_config).docId,
          },
        })

      for (const [tag, error] of [
        ['web', 'is refused, group tags must start with vdf:'],
        ['vdf:quarantine', "is the quarantine tag, it can't be a group tag"],
      ]) {
        const { result } = await publish({ web: { tags: ['vdf:role=web', tag] } })
        assert.equal(result.published, false)
        assert.ok(result.error.includes(`group "web": tag "${tag}" ${error}`), result.error)
      }
      assert.equal(
        xo.calls.some(call => call.fn === 'publish'),
        false
      )

      // only publishing is refused
      assert.deepEqual((await xo.route('get', '/pools/{id}/policy', { params: { id: POOL } })).result.document, old)

      assert.equal((await publish({ web: { tags: ['vdf:role=web'] } })).result.published, true)
    } finally {
      plugin.unload()
    }
  })

  test('a group on a network tag of another shape is refused, naming it; an old document is still read', async () => {
    const old = { ...document(), groups: { web: { tags: ['vdf:role=web'], networks: ['dmz'] } } }
    const xo = fakeXo({ otherConfig: { 'vdf:policy': text(old) } })
    const plugin = await loaded(xo)
    try {
      const publish = groups =>
        xo.route('post', '/pools/{id}/actions/publish_policy', {
          params: { id: POOL },
          body: {
            policy: text({ ...document(), groups }),
            expectedDocId: publishedPolicy(xo.xapi.pool.other_config).docId,
          },
        })

      const { result } = await publish({ web: { tags: ['vdf:role=web'], networks: ['dmz'] } })
      assert.equal(result.published, false)
      assert.ok(result.error.includes('group "web": network tag "dmz" is refused, network tags look like vdf:net=dmz'))
      assert.equal(
        xo.calls.some(call => call.fn === 'publish'),
        false
      )

      // only publishing is refused
      assert.deepEqual((await xo.route('get', '/pools/{id}/policy', { params: { id: POOL } })).result.document, old)

      assert.equal(
        (await publish({ web: { tags: ['vdf:role=web'], networks: ['vdf:net=dmz'] } })).result.published,
        true
      )
    } finally {
      plugin.unload()
    }
  })

  test('nothing published yet: the expected id is empty', async () => {
    const xo = fakeXo()
    const plugin = await loaded(xo)
    try {
      const refused = await xo.route('post', '/pools/{id}/actions/publish_policy', {
        params: { id: POOL },
        body: { policy: text(document()), expectedDocId: 'abc' },
      })
      assert.equal(refused.result.conflict, true)

      const { result } = await xo.route('post', '/pools/{id}/actions/publish_policy', {
        params: { id: POOL },
        body: { policy: text(document()), expectedDocId: '' },
      })
      assert.equal(result.published, true)
    } finally {
      plugin.unload()
    }
  })

  test('published from the expected document: recorded in the history, with what it replaced', async () => {
    const xo = fakeXo({ otherConfig: { 'vdf:policy': text(document(22)) } })
    const plugin = await loaded(xo)
    try {
      const expectedDocId = publishedPolicy(xo.xapi.pool.other_config).docId

      const { result } = await xo.route('post', '/pools/{id}/actions/publish_policy', {
        params: { id: POOL },
        body: { policy: text(document(80)), expectedDocId },
      })
      assert.equal(result.published, true)

      const { entries } = (await xo.route('get', '/pools/{id}/history', { params: { id: POOL } })).result
      assert.equal(entries.length, 2)
      const [first, second] = entries
      // what the pool held before XO kept a history
      assert.equal(first.docId, expectedDocId)
      assert.equal(first.publishedAt, null)
      assert.equal(second.previousDocId, expectedDocId)
      assert.equal(second.docId, result.document)
      assert.equal(second.publishedBy, 'admin@example.org')
      assert.equal(second.summary.modified, 1)
      assert.equal(second.document, undefined)

      const version = (await xo.route('get', '/pools/{id}/history/{entry}', { params: { id: POOL, entry: '2' } }))
        .result
      assert.deepEqual(version.document.policies[0].ingress[0].ports, [80])
      assert.equal(version.previous.docId, expectedDocId)

      const missing = await xo.route('get', '/pools/{id}/history/{entry}', { params: { id: POOL, entry: '9' } })
      assert.equal(missing.status, 404)

      // publishing the same document again adds nothing
      await xo.route('post', '/pools/{id}/actions/publish_policy', {
        params: { id: POOL },
        body: { policy: text(document(80)), expectedDocId: result.document },
      })
      assert.equal((await xo.route('get', '/pools/{id}/history', { params: { id: POOL } })).result.entries.length, 2)
    } finally {
      plugin.unload()
    }
  })
})

describe('hosts whose agent lacks what the document needs (vdf#2)', () => {
  const old = [{ host: 'xcp-b', agent: 'spike-1', maxFormat: 5, inferred: true, missing: ['egress'] }]

  test('a pool publish is refused, naming them, unless forced; forced is in the history', async () => {
    const xo = fakeXo({ agent: { lacking: { [POOL]: old } } })
    const plugin = await loaded(xo)
    try {
      const check = (
        await xo.route('post', '/pools/{id}/actions/check_policy', {
          params: { id: POOL },
          body: { policy: text(document()) },
        })
      ).result
      assert.deepEqual([check.ok, check.lacking, check.refused], [true, old, 'refused: xcp-b'])

      const refused = (
        await xo.route('post', '/pools/{id}/actions/publish_policy', {
          params: { id: POOL },
          body: { policy: text(document()), expectedDocId: '' },
        })
      ).result
      assert.deepEqual(
        [refused.ok, refused.published, refused.error, refused.lacking],
        [false, false, 'refused: xcp-b', old]
      )
      assert.equal(xo.xapi.pool.other_config['vdf:policy'], undefined)
      assert.equal(xo.calls.findLast(call => call.fn === 'publish').args.force, undefined)

      const forced = (
        await xo.route('post', '/pools/{id}/actions/publish_policy', {
          params: { id: POOL },
          body: { policy: text(document()), expectedDocId: '', force: true },
        })
      ).result
      assert.deepEqual([forced.ok, forced.published, forced.forced], [true, true, true])
      assert.equal(xo.calls.findLast(call => call.fn === 'publish').args.force, 'true')
      const { entries } = (await xo.route('get', '/pools/{id}/history', { params: { id: POOL } })).result
      assert.deepEqual(entries.at(-1).forced, old)
    } finally {
      plugin.unload()
    }
  })

  test('a global publish is refused for such a pool unless forced on it, and its syncs stay forced', async () => {
    const xo = fakeXo({ pools: { A: {}, B: {} }, agent: { lacking: { B: old } } })
    const plugin = await loaded(xo)
    const body = { policy: text(document()), scope: { all: true } }
    try {
      const check = (await xo.route('post', '/global/actions/check', { body })).result
      const b = check.pools.find(pool => pool.id === 'B')
      assert.equal(check.ok, false)
      assert.deepEqual([b.ok, b.error, b.lacking], [false, 'refused: xcp-b', old])
      assert.equal(check.pools.find(pool => pool.id === 'A').ok, true)

      const refused = (await xo.route('post', '/global/actions/publish', { body: { ...body, revision: 0 } })).result
      assert.deepEqual([refused.published, refused.ok], [false, false])
      assert.equal(xo.xapis.A.pool.other_config['vdf:policy'], undefined)

      const forced = (
        await xo.route('post', '/global/actions/publish', { body: { ...body, revision: 0, forcePools: ['B'] } })
      ).result
      assert.deepEqual([forced.published, forced.ok], [true, true])
      assert.equal(forced.pools.find(pool => pool.id === 'B').forced, true)
      assert.notEqual(xo.xapis.B.pool.other_config['vdf:policy'], undefined)
      const publishes = pool => xo.calls.filter(call => call.pool === pool && call.fn === 'publish')
      assert.equal(publishes('A').at(-1).args.force, undefined)
      assert.equal(publishes('B').at(-1).args.force, 'true')
      const { entries } = (await xo.route('get', '/global/history')).result
      assert.deepEqual(entries.at(-1).forcePools, ['B'])

      // a sync of the same revision (B lost its document): forced again
      delete xo.xapis.B.pool.other_config['vdf:policy']
      await plugin.syncNow()
      assert.equal(publishes('B').at(-1).args.force, 'true')
    } finally {
      plugin.unload()
    }
  })
})

describe('global publish', () => {
  const globalBody = (revision, port = 22) => ({
    policy: text(document(port)),
    scope: { all: true },
    revision,
  })

  test('refused from an older revision, recorded in the history otherwise', async () => {
    const xo = fakeXo()
    const plugin = await loaded(xo)
    try {
      const first = (await xo.route('post', '/global/actions/publish', { body: globalBody(0) })).result
      assert.equal(first.published, true)
      assert.equal(first.revision, 1)

      // like a pool publish: a conflict the UI rebases, nothing written
      const stale = (await xo.route('post', '/global/actions/publish', { body: globalBody(0, 80) })).result
      assert.deepEqual([stale.published, stale.conflict, stale.revision], [false, true, 1])
      const blind = (await xo.route('post', '/global/actions/publish', { body: globalBody(undefined, 80) })).result
      assert.deepEqual([blind.published, blind.conflict], [false, true])

      await xo.route('post', '/global/actions/publish', { body: globalBody(1, 80) })

      const { entries } = (await xo.route('get', '/global/history')).result
      assert.deepEqual(
        entries.map(entry => [entry.id, entry.revision, entry.publishedBy]),
        [
          [1, 1, 'admin@example.org'],
          [2, 2, 'admin@example.org'],
        ]
      )
      const version = (await xo.route('get', '/global/history/{entry}', { params: { entry: '2' } })).result
      assert.deepEqual(version.scope, { all: true })
      assert.equal(version.previous.revision, 1)
    } finally {
      plugin.unload()
    }
  })

  test("the pool's history has what the global sync wrote: successive syncs are one entry", async () => {
    const xo = fakeXo({ otherConfig: { 'vdf:policy': text(document(22)) } })
    const plugin = await loaded(xo)
    try {
      const held = publishedPolicy(xo.xapi.pool.other_config).docId
      await xo.route('post', '/global/actions/publish', { body: globalBody(0) })
      const synced = publishedPolicy(xo.xapi.pool.other_config).docId
      await xo.route('post', '/global/actions/publish', { body: globalBody(1, 80) })
      const resynced = publishedPolicy(xo.xapi.pool.other_config).docId
      assert.notEqual(synced, resynced)

      let { entries } = (await xo.route('get', '/pools/{id}/history', { params: { id: POOL } })).result
      assert.deepEqual(
        entries.map(entry => [entry.docId, entry.previousDocId, entry.sync?.revision, entry.sync?.times]),
        [
          [held, null, undefined, undefined],
          [resynced, held, 2, 2],
        ]
      )
      // the pool's own part didn't change
      assert.deepEqual([entries[1].summary.added, entries[1].summary.modified, entries[1].summary.removed], [0, 0, 0])

      // a pool publish then has the version it replaced
      const own = JSON.parse(xo.xapi.pool.other_config['vdf:policy'])
      own.groups.extra = { ips: ['10.0.0.9'] }
      const { result } = await xo.route('post', '/pools/{id}/actions/publish_policy', {
        params: { id: POOL },
        body: { policy: JSON.stringify(own), expectedDocId: resynced },
      })
      assert.equal(result.published, true)
      ;({ entries } = (await xo.route('get', '/pools/{id}/history', { params: { id: POOL } })).result)
      const last = entries[entries.length - 1]
      assert.equal(last.summary.added, 1)
      const version = (
        await xo.route('get', '/pools/{id}/history/{entry}', { params: { id: POOL, entry: String(last.id) } })
      ).result
      assert.equal(version.previous.docId, resynced)
    } finally {
      plugin.unload()
    }
  })

  test('sync results survive a restart, the stored configuration starts the history', async () => {
    const store = fakeStore()
    const xo = fakeXo({ store })
    const plugin = await loaded(xo)
    await xo.route('post', '/global/actions/publish', { body: globalBody(0) })
    plugin.unload()
    await store.del('history:global')

    const restarted = fakeXo({ store, otherConfig: xo.xapi.pool.other_config })
    const plugin2 = await loaded(restarted)
    try {
      const status = (await restarted.route('get', '/global')).result
      assert.equal(status.pools[0].sync.ok, true)
      assert.equal(status.pools[0].sync.revision, 1)

      const { entries } = (await restarted.route('get', '/global/history')).result
      assert.deepEqual(
        entries.map(entry => entry.revision),
        [1]
      )
    } finally {
      plugin2.unload()
    }
  })
})

describe('across pools', () => {
  const globalDocument = {
    groups: { web: { tags: ['vdf:role=web'] } },
    policies: [
      { name: 'web', appliedTo: 'web', default: 'drop', ingress: [{ id: 1, from: 'web', proto: 'tcp', ports: [80] }] },
    ],
  }
  const publishGlobal = (xo, revision) =>
    xo.route('post', '/global/actions/publish', {
      body: { policy: text(globalDocument), scope: { all: true }, revision },
    })
  const webVm = {
    id: 'vm-a1',
    name_label: 'web-1',
    $pool: 'A',
    power_state: 'Running',
    tags: ['vdf:role=web'],
    addresses: { '0/ipv4/0': '10.0.0.5' },
  }
  const ipsIn = (xo, poolId) => JSON.parse(xo.xapis[poolId].pool.other_config['vdf:policy']).groups['global:web'].ips

  test('a pool XO loses keeps its members in the others until its server is removed', async () => {
    const xo = fakeXo({ pools: { A: {}, B: {} }, vms: [webVm] })
    const plugin = await loaded(xo)
    try {
      await publishGlobal(xo, 0)
      assert.deepEqual(ipsIn(xo, 'B'), ['10.0.0.5'])

      xo.disconnect('A')
      const status = (await xo.route('get', '/global')).result
      assert.deepEqual(
        status.pools.map(pool => [pool.id, pool.state]),
        [
          ['B', 'in-sync'],
          ['A', 'unreachable'],
        ]
      )
      assert.equal(status.members.web[0].stale, true)

      const republished = (await publishGlobal(xo, 1)).result
      assert.equal(republished.ok, true)
      assert.equal(republished.pools.find(pool => pool.id === 'A').unreachable, true)
      assert.deepEqual(ipsIn(xo, 'B'), ['10.0.0.5'])

      xo.removeServer('A')
      await publishGlobal(xo, 2)
      assert.deepEqual(ipsIn(xo, 'B'), [])
      assert.deepEqual(
        (await xo.route('get', '/global')).result.pools.map(pool => pool.id),
        ['B']
      )
    } finally {
      plugin.unload()
    }
  })

  test("a pool holding another XO's global part is left alone until taken over", async () => {
    const otherGlobal = text({ groups: { 'global:theirs': { ips: ['192.0.2.1'] } }, policies: [] })
    const xo = fakeXo({
      pools: {
        A: {},
        B: { otherConfig: { 'vdf:policy': otherGlobal, 'vdf:global.owner': '{"id":"other","name":"xo-other"}' } },
      },
    })
    const plugin = await loaded(xo)
    try {
      const result = (await publishGlobal(xo, 0)).result
      assert.equal(result.ok, true)
      assert.equal(result.pools.find(pool => pool.id === 'B').otherXo, true)
      assert.equal(
        xo.calls.some(call => call.pool === 'B' && call.fn === 'publish'),
        false
      )
      const ours = JSON.parse(xo.xapis.A.pool.other_config['vdf:global.owner'])
      assert.equal(ours.id, (await xo.route('get', '/global')).result.instance.id)

      const status = (await xo.route('get', '/global')).result
      assert.deepEqual(
        status.pools.map(pool => [pool.id, pool.state, pool.owner]),
        [
          ['A', 'in-sync', undefined],
          ['B', 'other-xo', 'xo-other'],
        ]
      )

      // the pool's own edits keep the other XO's part
      await xo.route('post', '/pools/{id}/actions/publish_policy', {
        params: { id: 'B' },
        body: { policy: text(document()) },
      })
      const published = JSON.parse(xo.xapis.B.pool.other_config['vdf:policy'])
      assert.deepEqual(Object.keys(published.groups), ['global:theirs', 'web'])

      // refused if the owner isn't the one the user saw
      const refused = await xo.route('post', '/pools/{id}/actions/take_over_global', {
        params: { id: 'B' },
        body: { expectedOwner: '' },
      })
      assert.deepEqual([refused.status, refused.result.conflict, refused.result.owner.id], [409, true, 'other'])
      assert.equal(status.pools[1].ownerId, 'other')

      const { previous } = (
        await xo.route('post', '/pools/{id}/actions/take_over_global', {
          params: { id: 'B' },
          body: { expectedOwner: 'other' },
        })
      ).result
      assert.equal(previous.name, 'xo-other')
      assert.equal((await xo.route('get', '/global')).result.pools[1].state, 'behind')
    } finally {
      plugin.unload()
    }
  })

  // vdf#81: a fresh XO in place of a lost one, without its global
  // configuration, would write the pool without the global rules it holds
  test('taking over a pool is refused when it would remove the global part the pool holds', async () => {
    const otherGlobal = text({ groups: { 'global:theirs': { ips: ['192.0.2.1'] } }, policies: [] })
    const xo = fakeXo({
      pools: {
        B: { otherConfig: { 'vdf:policy': otherGlobal, 'vdf:global.owner': '{"id":"other","name":"xo-other"}' } },
      },
    })
    const plugin = await loaded(xo)
    try {
      const refused = await xo.route('post', '/pools/{id}/actions/take_over_global', {
        params: { id: 'B' },
        body: { expectedOwner: 'other' },
      })
      assert.deepEqual([refused.status, refused.result.conflict, refused.result.dropsGlobal], [409, true, true])
      assert.match(refused.result.error, /no global configuration/)
      assert.equal(JSON.parse(xo.xapis.B.pool.other_config['vdf:global.owner']).id, 'other')
      assert.equal(xo.xapis.B.pool.other_config['vdf:policy'], otherGlobal)

      const { previous } = (
        await xo.route('post', '/pools/{id}/actions/take_over_global', {
          params: { id: 'B' },
          body: { expectedOwner: 'other', dropGlobal: true },
        })
      ).result
      assert.equal(previous.name, 'xo-other')
    } finally {
      plugin.unload()
    }
  })
})

describe('global write path', () => {
  const globalDocument = {
    groups: { web: { tags: ['vdf:role=web'] } },
    policies: [
      { name: 'web', appliedTo: 'web', default: 'drop', ingress: [{ id: 1, from: 'web', proto: 'tcp', ports: [80] }] },
    ],
  }
  const publishGlobal = (xo, revision = 0, scope = { all: true }) =>
    xo.route('post', '/global/actions/publish', { body: { policy: text(globalDocument), scope, revision } })
  const ownerOf = (xo, poolId) => xo.xapis[poolId].pool.other_config['vdf:global.owner']
  const poolDocumentOf = (xo, poolId) => JSON.parse(xo.xapis[poolId].pool.other_config['vdf:policy'])

  test("a global write doesn't undo a pool publish that landed meanwhile", async () => {
    // the global write is held at the agent while a pool admin publishes
    let release
    let onHeld
    const isHeld = new Promise(resolve => (onHeld = resolve))
    let held = false
    const agent = {
      beforePublish: async () => {
        if (!held) {
          held = true
          onHeld()
          await new Promise(resolve => (release = resolve))
        }
      },
    }
    const xo = fakeXo({ agent })
    const plugin = await loaded(xo)
    try {
      const globalWrite = publishGlobal(xo)
      await isHeld
      const poolWrite = xo.route('post', '/pools/{id}/actions/publish_policy', {
        params: { id: POOL },
        body: { policy: text(document(8080)) },
      })
      release()
      await Promise.all([globalWrite, poolWrite])

      // the pool publish waited for the global write, then composed on it
      const final = poolDocumentOf(xo, POOL)
      assert.deepEqual(final.policies.find(policy => policy.name === 'web').ingress[0].ports, [8080])
      assert.ok(final.groups['global:web'])
    } finally {
      plugin.unload()
    }
  })

  test('a refused write claims nothing, and is reported as a partial publish', async () => {
    const xo = fakeXo({ pools: { A: {}, B: {} }, agent: { refuse: ['B'] } })
    const plugin = await loaded(xo)
    try {
      const result = (await publishGlobal(xo)).result
      assert.deepEqual([result.published, result.ok, result.partial], [true, false, true])
      assert.deepEqual(
        result.pools.map(pool => [pool.id, pool.ok]),
        [
          ['A', true],
          ['B', false],
        ]
      )
      assert.ok(ownerOf(xo, 'A'))
      assert.equal(ownerOf(xo, 'B'), undefined)

      // retried within seconds, not after the sync backoff
      const { sync } = (await xo.route('get', '/global')).result.pools.find(pool => pool.id === 'B')
      assert.equal(sync.ok, false)
      assert.ok(sync.retryAt - sync.at <= 5e3)
    } finally {
      plugin.unload()
    }
  })

  test('a scope naming a pool XO does not know is refused', async () => {
    const xo = fakeXo()
    const plugin = await loaded(xo)
    try {
      const result = (await publishGlobal(xo, 0, { pools: [POOL, 'typo'] })).result
      assert.equal(result.published, false)
      assert.match(result.error, /unknown pool in the scope: typo/)
      assert.equal(xo.calls.length, 0)
    } finally {
      plugin.unload()
    }
  })
})

describe('permissions', () => {
  const viewer = { id: 'u1', email: 'viewer@example.org', permission: 'none' }

  test('a user with an ACL on the pool sees its firewall, and changes it with administrate', async () => {
    const xo = fakeXo({ pools: { A: {}, B: {} }, acls: [['u1', 'A', 'view']] })
    const plugin = await loaded(xo)
    try {
      const policy = await xo.route('get', '/pools/{id}/policy', { params: { id: 'A' }, user: viewer })
      assert.equal(policy.status, 200)
      assert.equal(policy.result.canEdit, false)

      const publish = await xo.route('post', '/pools/{id}/actions/publish_policy', {
        params: { id: 'A' },
        body: { policy: text(document()) },
        user: viewer,
      })
      assert.equal(publish.status, 403)
      assert.equal(xo.calls.length, 0)

      assert.equal((await xo.route('get', '/pools/{id}/policy', { params: { id: 'B' }, user: viewer })).status, 403)

      const global = (await xo.route('get', '/global', { user: viewer })).result
      assert.equal(global.canEdit, false)
      assert.deepEqual(
        global.pools.map(pool => pool.id),
        ['A']
      )

      const operator = fakeXo({ acls: [['u1', POOL, 'administrate']] })
      const plugin2 = await loaded(operator)
      try {
        const { status, result } = await operator.route('post', '/pools/{id}/actions/publish_policy', {
          params: { id: POOL },
          body: { policy: text(document()) },
          user: viewer,
        })
        assert.equal(status, 200)
        assert.equal(result.published, true)
      } finally {
        plugin2.unload()
      }
    } finally {
      plugin.unload()
    }
  })
})

describe('firewall rights (vdf#141)', () => {
  const user = { id: 'u1', email: 'u1@example.org', permission: 'none' }
  const NO_RIGHT = {
    read: false,
    publish: false,
    membership: false,
    'quarantine:add': false,
    'quarantine:remove': false,
  }
  const message = action =>
    `this needs the firewall ${action} privilege on the pool, or the ${action === 'read' ? 'view' : 'administrate'} permission on it`

  // the pool routes, with the firewall action each one takes
  const POOL_ROUTES = [
    ['get', '/pools/{id}/draft', 'publish'],
    ['post', '/pools/{id}/actions/save_draft', 'publish'],
    ['post', '/pools/{id}/actions/delete_draft', 'publish'],
    ['get', '/pools/{id}/policy', 'read'],
    ['post', '/pools/{id}/actions/check_policy', 'publish'],
    ['post', '/pools/{id}/actions/publish_policy', 'publish'],
    ['get', '/pools/{id}/history', 'read'],
    ['post', SET_QUARANTINE, 'read'],
    ['post', '/pools/{id}/actions/acknowledge_quarantine_lifted', 'quarantine:remove'],
    ['get', '/pools/{id}/history/{entry}', 'read'],
    ['post', '/pools/{id}/actions/trace', 'read'],
    ['get', '/pools/{id}/sdn_controller', 'read'],
    ['get', '/pools/{id}/stats', 'read'],
    ['get', '/pools/{id}/rule-log', 'read'],
    ['get', '/pools/{id}/monitor', 'read'],
  ]

  test('each pool route takes its firewall action on the pool, and says which', async () => {
    const xo = fakeXo()
    const plugin = await loaded(xo)
    try {
      for (const [method, endpoint, action] of POOL_ROUTES) {
        xo.firewallRightsAsked.length = 0
        const { status, result } = await xo.route(method, endpoint, {
          params: { id: POOL, entry: '1' },
          body: {},
          user,
        })
        assert.equal(status, 403, endpoint)
        assert.deepEqual(xo.firewallRightsAsked, [['u1', POOL, action]], endpoint)
        assert.equal(result.error, message(action), endpoint)
      }
      assert.equal(xo.calls.length, 0)
    } finally {
      plugin.unload()
    }
  })

  test('RBAC privileges on a pool open its routes, and GET policy says which', async () => {
    const xo = fakeXo({
      pools: { A: {}, B: {} },
      privileges: [
        ['u1', 'A', 'read'],
        ['u1', 'A', 'publish'],
        ['u1', 'B', 'quarantine'],
      ],
    })
    const plugin = await loaded(xo)
    try {
      const policy = await xo.route('get', '/pools/{id}/policy', { params: { id: 'A' }, user })
      assert.equal(policy.status, 200)
      assert.deepEqual(policy.result.rights, { ...NO_RIGHT, read: true, publish: true })
      assert.equal(policy.result.canEdit, true)

      const publish = await xo.route('post', '/pools/{id}/actions/publish_policy', {
        params: { id: 'A' },
        body: { policy: text(document()) },
        user,
      })
      assert.equal(publish.status, 200)
      assert.equal(publish.result.published, true)

      // quarantine privileges alone don't show the firewall
      const other = await xo.route('get', '/pools/{id}/policy', { params: { id: 'B' }, user })
      assert.equal(other.status, 403)
      assert.equal(other.result.error, message('read'))

      const global = (await xo.route('get', '/global', { user })).result
      assert.equal(global.canEdit, false)
      assert.deepEqual(
        global.pools.map(pool => pool.id),
        ['A']
      )
    } finally {
      plugin.unload()
    }
  })

  test('legacy ACLs still count: view reads, administrate does everything', async () => {
    const viewer = { id: 'u2', email: 'u2@example.org', permission: 'none' }
    const xo = fakeXo({
      pools: { A: {}, B: {} },
      acls: [
        ['u1', 'A', 'administrate'],
        ['u2', 'A', 'view'],
      ],
    })
    const plugin = await loaded(xo)
    try {
      const rightsOf = async who =>
        (await xo.route('get', '/pools/{id}/policy', { params: { id: 'A' }, user: who })).result
      assert.deepEqual((await rightsOf(user)).rights, {
        read: true,
        publish: true,
        membership: true,
        'quarantine:add': true,
        'quarantine:remove': true,
      })
      const { rights, canEdit } = await rightsOf(viewer)
      assert.deepEqual(rights, { ...NO_RIGHT, read: true })
      assert.equal(canEdit, false)
    } finally {
      plugin.unload()
    }
  })

  test('a pool XO lost leaves the global status to the pools a user may see', async () => {
    const xo = fakeXo({
      pools: { A: {}, B: {} },
      acls: [
        ['u1', 'A', 'view'],
        ['u1', 'B', 'view'],
      ],
    })
    const plugin = await loaded(xo)
    try {
      await xo.route('get', '/global')
      xo.disconnect('A')
      assert.deepEqual(
        (await xo.route('get', '/global', { user })).result.pools.map(pool => pool.id),
        ['B']
      )
      assert.deepEqual(
        (await xo.route('get', '/global')).result.pools.map(pool => pool.id),
        ['B', 'A']
      )
    } finally {
      plugin.unload()
    }
  })

  test('an administrator has every right; a request without a user none', async () => {
    const xo = fakeXo()
    const plugin = await loaded(xo)
    try {
      const policy = await xo.route('get', '/pools/{id}/policy', { params: { id: POOL } })
      assert.equal(Object.values(policy.result.rights).every(Boolean), true)
      assert.equal((await xo.route('get', '/pools/{id}/policy', { params: { id: POOL }, user: null })).status, 403)
    } finally {
      plugin.unload()
    }
  })
})

describe('VM quarantine', () => {
  const operator = { id: 'operator', permission: 'none' }
  const ordinaryTags = ['production', 'vdf:role=app']
  const makeVm = () => ({ id: 'vm-1', type: 'VM', _xapiRef: 'OpaqueRef:vm-1', $pool: 'A', tags: [...ordinaryTags] })
  const set = (xo, quarantined, id = 'A', user = operator) =>
    xo.route('post', SET_QUARANTINE, { params: { id }, body: { vm: 'vm-1', quarantined }, user })

  test('changes one tag without an agent, serializes retries and checks both directions on every request', async t => {
    const vm = makeVm()
    const grant = ['operator', 'A', 'quarantine:add']
    const xo = fakeXo({ vms: [vm], pools: { A: {}, B: {} }, privileges: [['operator', 'A', 'read'], grant] })
    const plugin = await loaded(xo)
    t.after(() => plugin.unload())

    const [first, retry] = await Promise.all([set(xo, true), set(xo, true)])
    assert.deepEqual(first, { status: 200, result: { vm: vm.id, quarantined: true, changed: true } })
    assert.deepEqual(retry, { status: 200, result: { vm: vm.id, quarantined: true, changed: false } })
    assert.deepEqual(xo.vmTags.get(vm.id), [...ordinaryTags, QUARANTINE_TAG])
    assert.deepEqual([...xo.notes], [{ actor: operator.id, vm: vm.id, change: { added: [QUARANTINE_TAG] } }])
    await assert.rejects(set(xo, false), /forbidden/)
    grant[2] = 'quarantine:remove'
    await assert.rejects(set(xo, true), /forbidden/) // a no-op still needs permission
    assert.deepEqual((await set(xo, false)).result, { vm: vm.id, quarantined: false, changed: true })
    assert.equal((await set(xo, false)).result.changed, false)
    assert.deepEqual(xo.vmTags.get(vm.id), ordinaryTags)
    assert.equal(xo.notes.size, 2)
    assert.deepEqual(
      xo.calls.filter(call => call.method !== 'VM.get_tags').map(call => call.method),
      ['VM.add_tags', 'VM.remove_tags']
    )
  })

  test('will not follow a moved VM, including a move while the tag guard is running', async t => {
    const vm = makeVm()
    const xo = fakeXo({ vms: [vm], pools: { A: {}, B: {} }, privileges: [['operator', 'A', '*']] })
    const plugin = await loaded(xo)
    t.after(() => plugin.unload())
    const guard = xo.checkTagsChange
    xo.checkTagsChange = async (...args) => {
      const cancel = await guard(...args)
      vm.$pool = 'B'
      return cancel
    }
    assert.equal((await set(xo, true)).status, 409)
    assert.equal((await set(xo, true, 'A', ADMIN)).status, 409)
    assert.equal((await set(xo, true, 'B')).status, 403)
    assert.equal(xo.notes.size, 0)
    assert.deepEqual(
      xo.calls.map(call => call.method),
      ['VM.get_tags']
    )
  })

  test('cancels the audit note on XAPI failure and lets the next request retry', async t => {
    const xo = fakeXo({ vms: [makeVm()], pools: { A: {} }, acls: [['operator', 'A', 'administrate']] })
    const plugin = await loaded(xo)
    t.after(() => plugin.unload())
    xo.writeError = new Error('XAPI failed')
    await assert.rejects(set(xo, true), /XAPI failed/)
    assert.equal(xo.notes.size, 0)
    xo.writeError = undefined
    assert.equal((await set(xo, true)).result.changed, true)
    assert.equal(xo.notes.size, 1)
  })

  // Optional: needs a built REST API and a loopback listener. Exercise the
  // real HTTP middleware, operator template, core tag guard and event watcher.
  test('operator through REST', { skip: process.env.VDF_REST_TEST !== '1' }, async t => {
    const { default: express } = await import('express')
    const { default: setupRestApi } = await import('@xen-orchestra/rest-api')
    const { featureUnauthorized, noSuchObject } = await import('xo-common/api-errors.js')
    const { default: ReservedTags } = await import('../xo-server/src/xo-mixins/reserved-tags.mjs')
    const { FIREWALL_OPERATOR } = await import('../xo-server/src/xo-mixins/acls-v2/template-roles.mjs')
    const vm = makeVm()
    const hidden = { ...vm, id: 'hidden', _xapiRef: 'OpaqueRef:hidden' }
    const other = { ...vm, id: 'vm-2', _xapiRef: 'OpaqueRef:vm-2', $pool: 'B' }
    const xo = fakeXo({
      vms: [vm, hidden, other],
      pools: { A: {}, B: {} },
      networks: { 'net-0': { $pool: 'A', _xapiRef: 'OpaqueRef:net-0' } },
    })
    const getObject = xo.getObject
    xo.getObject = (id, type) => {
      try {
        return getObject(id, type)
      } catch {
        throw noSuchObject(id, type)
      }
    }
    const privileges = FIREWALL_OPERATOR.privileges.map((privilege, i) => ({
      ...privilege,
      roleId: 'operator',
      id: String(i),
      selector: privilege.resource === 'firewall' ? 'id:A' : privilege.resource === 'vm' ? '!id:hidden' : undefined,
    }))
    xo.getAclV2UserPrivileges = async () => privileges
    xo.hooks = new EventEmitter()
    xo.objects = new EventEmitter()
    xo.emit = (...args) => xo.events.emit(...args)
    const guard = new ReservedTags(xo)
    xo.hasFirewallRight = guard.hasFirewallRight.bind(guard)
    xo.checkTagsChange = guard.checkTagsChange.bind(guard)
    xo.hooks.emit('start')
    const changes = []
    xo.on('xo:reservedTagChanged', change => changes.push(change))

    const app = express()
    app.use((req, res, next) => {
      req.cookies = {}
      next()
    })
    xo.apiContext = { user: operator }
    xo.runWithApiContext = (_, next) => next()
    xo.tasks = { create: () => ({ run: cb => cb() }) }
    const { mountExternalRoute } = setupRestApi(app, xo)
    xo.registerRestRoutes = (routes, base) => {
      const unregister = routes.map(route => mountExternalRoute({ ...route, endpoint: base + route.endpoint }))
      return () => unregister.forEach(fn => fn())
    }
    const plugin = await loaded(xo)
    t.after(() => plugin.unload())
    // An external lift should appear in history and be resolved by this request.
    xo.objects.emit('add', { [vm.id]: { ...vm, tags: [...vm.tags, QUARANTINE_TAG] } })
    xo.objects.emit('update', { [vm.id]: vm })
    const server = app.listen(0, '127.0.0.1')
    t.after(() => server.close())
    await new Promise((resolve, reject) => server.once('listening', resolve).once('error', reject))
    const root = `http://127.0.0.1:${server.address().port}/rest/v0`
    const request = (body, pool = 'A') =>
      fetch(`${root}/plugins/vdf/pools/${pool}/actions/set_quarantine`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    const checkLocking = () =>
      fetch(`${root}/plugins/vdf/vifs/actions/check_locking`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: vm.VIFs }),
      })
    const {
      vifs: [operatorVif],
    } = await (await checkLocking()).json()
    assert.equal(operatorVif.id, vm.VIFs[0])
    for (const key of ['ipv4', 'ipv6', 'lockingMode', 'vdf']) {
      assert.equal(operatorVif[key], false)
    }
    const add = { vm: vm.id, quarantined: true }
    const remove = { vm: vm.id, quarantined: false }
    assert.equal((await request({ quarantined: true })).status, 422)
    assert.equal((await request({ vm: vm.id, quarantined: 'true' })).status, 422)
    assert.equal((await request({ ...add, vm: 'unknown' })).status, 404)
    assert.equal((await request({ ...add, vm: hidden.id })).status, 403)
    assert.equal((await request({ ...add, vm: other.id })).status, 409)
    assert.equal((await request({ ...add, vm: other.id }, 'B')).status, 403)
    assert.equal((await fetch(`${root}/vms/${vm.id}/tags/ordinary`, { method: 'PUT' })).status, 403)
    assert.equal(xo.calls.length, 0)
    assert.deepEqual(await (await request({ ...add, tag: 'unrelated' })).json(), { ...add, changed: true })
    const emitUpdate = () => {
      vm.tags = xo.vmTags.get(vm.id)
      xo.objects.emit('update', { [vm.id]: vm })
    }
    emitUpdate()
    assert.deepEqual(vm.tags, [...ordinaryTags, QUARANTINE_TAG])
    const [lift] = privileges.splice(
      privileges.findIndex(p => p.action === 'quarantine:remove'),
      1
    )
    assert.equal((await request(remove)).status, 403)
    privileges.push(lift)
    assert.deepEqual(await (await request(remove)).json(), { ...remove, changed: true })
    emitUpdate()
    assert.deepEqual(vm.tags, ordinaryTags)
    assert.deepEqual(
      changes.map(({ userId, change, outsideXo }) => [userId, change, outsideXo]),
      [
        [undefined, 'remove', true],
        [operator.id, 'add', false],
        [operator.id, 'remove', false],
      ]
    )
    const history = await (await fetch(`${root}/plugins/vdf/pools/A/history`)).json()
    assert.equal(history.tagChanges.length, 1)
    assert.equal(history.tagChanges[0].resolution, 'requarantined')
    xo.getAclV2UserPrivileges = async () => {
      throw featureUnauthorized({ featureCode: 'RBAC' })
    }
    xo.hasPermissions = async () => true // legacy pool ACL cannot replace VM read
    assert.equal((await request(add)).status, 403)
    const lifecycle = (action, body) =>
      fetch(`${root}/plugins/vdf/pools/A/actions/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    const published = text(document())
    xo.xapis.A.pool.other_config['vdf:policy'] = published
    const disable = { expectedDocId: docId(published), revision: 0 }
    assert.equal((await lifecycle('disable', disable)).status, 403)
    assert.equal((await lifecycle('restore', { id: 'foreign', revision: 0 })).status, 403)
    const check = () => fetch(`${root}/plugins/vdf/pools/A/networks/net-0/strict_admission`)
    assert.equal((await check()).status, 403)
    xo.apiContext.user = ADMIN
    const {
      vifs: [adminVif],
    } = await (await checkLocking()).json()
    for (const key of ['ipv4', 'ipv6', 'lockingMode', 'vdf']) {
      assert.equal(adminVif[key], true)
    }
    const response = await check()
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal((await response.json()).total, 2)
    assert.equal((await lifecycle('disable', { expectedDocId: disable.expectedDocId })).status, 422)
    assert.deepEqual(await (await lifecycle('disable', disable)).json(), { ok: true })
    const { disabled } = await (await fetch(`${root}/plugins/vdf/pools/A/policy`)).json()
    assert.equal(disabled.canRestore, true)
    assert.deepEqual(await (await lifecycle('restore', { id: disabled.id, revision: 0 })).json(), { ok: true })
    assert.equal((await request(add)).status, 200)
    plugin.unload()
    assert.equal((await request(remove)).status, 404)
  })
})

describe('strict admission VIF preflight (vdf#142)', () => {
  const ref = 'OpaqueRef:network'
  const params = { id: POOL, network: 'net' }
  const check = (xo, user) => xo.route('get', STRICT_ADMISSION, { params, user })

  async function inventory(t) {
    const xo = fakeXo({
      networks: { net: { $pool: POOL, _xapiRef: ref, VIFs: [] } },
      privileges: [['delegate', POOL, '*']],
      acls: [['delegate', POOL, 'administrate']],
    })
    const plugin = await loaded(xo)
    t.after(() => plugin.unload())
    const vif = { uuid: 'first', network: ref, locking_mode: 'network_default' }
    const records = { 'OpaqueRef:one': vif }
    const network = { uuid: 'net', VIFs: ['OpaqueRef:one'] }
    const calls = []
    const result = { xo, vif, records, network, calls, after: network }
    xo.xapi.call = async (method, ...args) => {
      calls.push([method, ...args])
      if (method === 'network.get_record') {
        return calls.length === 1 ? result.network : result.after
      }
      assert.equal(method, 'VIF.get_all_records')
      return result.records
    }
    return result
  }

  test('uses the entire XAPI network, including detached VIFs, and only reads', async t => {
    const { xo, network, records, calls } = await inventory(t)
    for (const [uuid, locking_mode] of [
      ['z', 'locked'],
      ['a', 'unlocked'],
      ['b', 'future'],
      ['c', undefined],
      ['d', 'disabled'],
    ]) {
      const key = `OpaqueRef:${uuid}`
      network.VIFs.push(key)
      records[key] = { uuid, locking_mode, network: ref, currently_attached: false }
    }
    records['OpaqueRef:unrelated'] = { uuid: 'other', network: 'OpaqueRef:another', locking_mode: 'locked' }
    assert.deepEqual(await check(xo), {
      status: 200,
      result: {
        poolId: POOL,
        networkId: 'net',
        migration: { topology: 'unknown', blockedVifs: 6 },
        eligible: false,
        total: 6,
        inherited: 1,
        excluded: 1,
        blockers: [
          { id: 'a', mode: 'unlocked' },
          { id: 'b', mode: 'unknown' },
          { id: 'c', mode: 'unknown' },
          { id: 'z', mode: 'locked' },
        ],
      },
    })
    assert.deepEqual(calls, [['network.get_record', ref], ['VIF.get_all_records'], ['network.get_record', ref]])
  })

  test('accepts a complete empty network and ignores membership ordering', async t => {
    const data = await inventory(t)
    data.records['OpaqueRef:two'] = { uuid: 'second', network: ref, locking_mode: 'disabled' }
    data.network.VIFs.push('OpaqueRef:two')
    data.after = { ...data.network, VIFs: [...data.network.VIFs].reverse() }
    assert.deepEqual((await check(data.xo)).result, {
      poolId: POOL,
      networkId: 'net',
      migration: { topology: 'unknown', blockedVifs: 2 },
      eligible: true,
      total: 2,
      inherited: 1,
      excluded: 1,
      blockers: [],
    })
    data.after.VIFs = []
    data.records = {}
    assert.equal((await check(data.xo)).result.eligible, true)
  })

  test('distinguishes placement hints, private topology and VIF restrictions without extra calls', async t => {
    const data = await inventory(t)
    const { network, vif, xo } = data
    Object.assign(network, {
      PIFs: [],
      tags: [],
      managed: true,
      default_locking_mode: 'disabled',
      other_config: { 'vdf:strict': 'true' },
    })
    Object.assign(vif, { trunks: [], other_config: {} })
    const verify = async (topology, blockedVifs = 0) => {
      data.calls.length = 0
      const { result } = await check(xo)
      assert.deepEqual(result.migration, { topology, blockedVifs })
      assert.equal(result.eligible, true)
      assert.equal(data.calls.length, 3)
    }
    await verify('local')
    network.other_config.assume_network_is_shared = 'true'
    await verify('private')
    vif.trunks = [9]
    await verify('private', 1)
    vif.trunks = []
    vif.other_config = { 'vdf:locking': 'locked' }
    await verify('private', 1)
    vif.other_config = {}
    network.tags = ['vdf:unprotected']
    await verify('configuration')
    network.tags = []
    network.default_locking_mode = 'unlocked'
    await verify('configuration')
    network.PIFs = ['OpaqueRef:pif']
    await verify('uplink')
    data.calls.length = 0
    data.after = { ...network, PIFs: [] }
    assert.equal((await check(xo)).status, 409)
  })

  test('only XO administrators may request the full inventory', async t => {
    const { xo, calls } = await inventory(t)
    for (const user of [null, { id: 'delegate', permission: 'none' }]) {
      assert.equal((await check(xo, user)).status, 403)
    }
    assert.deepEqual(calls, [])
  })

  for (const [name, status, change] of [
    [
      'wrong pool',
      409,
      d => {
        d.xo.getObject('net', 'network').$pool = 'other'
      },
    ],
    [
      'wrong connection',
      409,
      d => {
        d.xo.xapi.pool.uuid = 'other'
      },
    ],
    [
      'wrong network',
      409,
      d => {
        d.network.uuid = 'other'
      },
    ],
    [
      'network replaced',
      409,
      d => {
        d.after = { ...d.network, uuid: 'other' }
      },
    ],
    [
      'VIF moved',
      409,
      d => {
        d.vif.network = 'OpaqueRef:elsewhere'
      },
    ],
    [
      'VIF missing from the network',
      409,
      d => {
        d.network.VIFs = []
      },
    ],
    [
      'membership changed',
      409,
      d => {
        d.after = { ...d.network, VIFs: [] }
      },
    ],
    [
      'partial VIF response',
      503,
      d => {
        d.records = {}
      },
    ],
    [
      'missing VIF response',
      503,
      d => {
        d.records = undefined
      },
    ],
    [
      'missing network VIFs',
      503,
      d => {
        delete d.network.VIFs
      },
    ],
    [
      'missing VIF network',
      503,
      d => {
        delete d.vif.network
      },
    ],
    [
      'missing VIF UUID',
      503,
      d => {
        delete d.vif.uuid
      },
    ],
    [
      'invalid reference',
      503,
      d => {
        d.network.VIFs = ['OpaqueRef:NULL']
      },
    ],
    [
      'duplicate reference',
      503,
      d => {
        d.network.VIFs.push('OpaqueRef:one')
      },
    ],
    [
      'duplicate VIF UUID',
      503,
      d => {
        d.network.VIFs.push('OpaqueRef:two')
        d.records['OpaqueRef:two'] = d.vif
      },
    ],
    [
      'XAPI failure',
      503,
      d => {
        d.xo.xapi.call = async () => {
          throw new Error('transport details')
        }
      },
    ],
    ['disconnected pool', 503, d => d.xo.disconnect(POOL)],
  ]) {
    test(`no verdict on ${name}`, async t => {
      const data = await inventory(t)
      change(data)
      const response = await check(data.xo)
      assert.equal(response.status, status)
      assert.deepEqual(Object.keys(response.result), ['error'])
      assert.doesNotMatch(response.result.error, /transport details/)
    })
  }
})

describe('config export', () => {
  test('exports the store and imports it back, once registered per process', async () => {
    // a fresh module: the config manager is registered once per process
    const { default: create } = await import('./index.mjs?config-export')
    const xo = fakeXo()
    const plugin = create({ xo })
    create({ xo }) // a second instance doesn't register again
    await plugin.load()
    try {
      await xo.route('post', '/global/actions/publish', {
        body: { policy: text(document()), scope: { all: true }, revision: 0 },
      })

      const exported = JSON.parse(JSON.stringify(await xo.configManagers.vdf.exporter()))
      assert.equal(exported.global.revision, 1)
      assert.equal(exported.history.global.length, 1)
      assert.equal(exported.syncs[POOL].ok, true)

      await xo.store.put('global', { revision: 9, document: { groups: {}, policies: [] }, scope: { all: true } })
      await xo.store.put('history:other', [])
      await xo.configManagers.vdf.importer(exported)

      assert.deepEqual(await xo.store.get('global'), exported.global)
      assert.equal(await xo.store.has('history:other'), false)
      // the loaded plugin follows the import
      assert.equal((await xo.route('get', '/global')).result.revision, 1)
    } finally {
      plugin.unload()
    }
  })
})

// vdf#21: in a pool the global configuration applies to, the emergency and
// securityops tiers are the global policies'
describe('tiers kept for global policies', () => {
  const emergencyAllow = {
    name: 'sos',
    tier: 'emergency',
    appliedTo: 'web',
    default: 'pass',
    ingress: [{ id: 7, from: 'any', proto: 'any' }],
  }
  const withEmergency = { ...document(), policies: [...document().policies, emergencyAllow] }
  const globalDocument = {
    groups: { db: { tags: ['vdf:role=db'] } },
    policies: [
      {
        name: 'no-dev',
        tier: 'securityops',
        appliedTo: 'db',
        default: 'pass',
        ingress: [{ id: 1, action: 'drop', from: 'any', proto: 'tcp' }],
      },
    ],
  }
  const publishGlobal = (xo, revision, scope = { all: true }) =>
    xo.route('post', '/global/actions/publish', { body: { policy: text(globalDocument), scope, revision } })
  const publishPool = (xo, poolId, doc) =>
    xo.route('post', '/pools/{id}/actions/publish_policy', { params: { id: poolId }, body: { policy: text(doc) } })

  test('a pool in scope publishes no policy of its own there, a pool out of scope does', async () => {
    const xo = fakeXo({ pools: { A: {}, B: {} } })
    const plugin = await loaded(xo)
    try {
      await publishGlobal(xo, 0, { pools: ['A'] })
      const agentCalls = xo.calls.length

      const refused = (await publishPool(xo, 'A', withEmergency)).result
      assert.equal(refused.published, false)
      assert.match(refused.error, /move "sos" to networkops or a later tier/)
      const check = (
        await xo.route('post', '/pools/{id}/actions/check_policy', {
          params: { id: 'A' },
          body: { policy: text(withEmergency) },
        })
      ).result
      assert.equal(check.ok, false)
      // refused by XO, before any agent sees it
      assert.equal(xo.calls.length, agentCalls)

      assert.equal((await publishPool(xo, 'B', withEmergency)).result.published, true)
    } finally {
      plugin.unload()
    }
  })

  test('a pool entering the scope with policies there is refused, with their names', async () => {
    const xo = fakeXo({ pools: { A: {}, B: {} } })
    const plugin = await loaded(xo)
    try {
      await publishPool(xo, 'B', withEmergency)
      const before = { ...xo.xapis.B.pool.other_config }

      const result = (await publishGlobal(xo, 0)).result
      assert.deepEqual([result.published, result.ok], [false, false])
      const poolB = result.pools.find(pool => pool.id === 'B')
      assert.deepEqual(poolB.reservedTiers, ['sos'])
      assert.match(poolB.error, /move "sos" to networkops/)
      // nothing written anywhere
      assert.deepEqual(xo.xapis.B.pool.other_config, before)
      assert.equal(xo.xapis.A.pool.other_config['vdf:policy'], undefined)

      // moved: the scope change goes through
      const moved = { ...withEmergency, policies: [...document().policies, { ...emergencyAllow, tier: 'networkops' }] }
      await publishPool(xo, 'B', moved)
      assert.equal((await publishGlobal(xo, 0)).result.ok, true)
    } finally {
      plugin.unload()
    }
  })

  test('a pool already in scope gets them anyway, flagged, and a warning at publish', async () => {
    const xo = fakeXo()
    const plugin = await loaded(xo)
    try {
      await publishGlobal(xo, 0)
      // an edit made outside XO (vdf-agent publish)
      const held = JSON.parse(xo.xapi.pool.other_config['vdf:policy'])
      xo.xapi.pool.other_config['vdf:policy'] = text({ ...held, policies: [...held.policies, emergencyAllow] })

      const status = (await xo.route('get', '/global')).result
      assert.deepEqual(status.pools[0].reservedTiers, ['sos'])

      const result = (await publishGlobal(xo, 1)).result
      assert.equal(result.ok, true)
      assert.match(result.pools[0].warnings.join('\n'), /"sos"\. The pool can't publish until they're moved/)
    } finally {
      plugin.unload()
    }
  })
})

// vdf#20: an export imported on another XO doesn't make it the first one
describe('identity on import', () => {
  test('export, import on a second XO: the ids differ, its pools are taken over explicitly', async () => {
    // fresh modules: one config manager per process, i.e. per module here
    const { default: createA } = await import('./index.mjs?xo-a')
    const { default: createB } = await import('./index.mjs?xo-b')
    const xoA = fakeXo({ pools: { A: {}, B: {} } })
    const pluginA = createA({ xo: xoA })
    await pluginA.load()
    const xoB = fakeXo({ pools: { A: {}, B: {} } })
    const pluginB = createB({ xo: xoB })
    await pluginB.load()
    try {
      await xoA.route('post', '/global/actions/publish', {
        body: { policy: text(document()), scope: { all: true }, revision: 0 },
      })
      const a = (await xoA.route('get', '/global')).result.instance
      // XO B is connected to the same pools: they hold what XO A wrote
      for (const id of ['A', 'B']) {
        xoB.xapis[id].pool.other_config = { ...xoA.xapis[id].pool.other_config }
      }
      const b = (await xoB.route('get', '/global')).result.instance

      await xoB.configManagers.vdf.importer(JSON.parse(JSON.stringify(await xoA.configManagers.vdf.exporter())))

      const status = (await xoB.route('get', '/global')).result
      assert.notEqual(status.instance.id, a.id)
      assert.deepEqual(status.instance, b)
      assert.deepEqual([status.replaces.id, status.replaces.name], [a.id, a.name])
      // the configuration came along, the pools stay XO A's
      assert.equal(status.revision, 1)
      assert.deepEqual(
        status.pools.map(pool => [pool.id, pool.state, pool.ownerId]),
        [
          ['A', 'other-xo', a.id],
          ['B', 'other-xo', a.id],
        ]
      )

      // refused if this XO replaces another one than the user saw
      const stale = await xoB.route('post', '/global/actions/take_over_replaced', { body: { replaces: 'other' } })
      assert.deepEqual([stale.status, stale.result.conflict], [409, true])

      const { result } = await xoB.route('post', '/global/actions/take_over_replaced', { body: { replaces: a.id } })
      assert.deepEqual(
        result.pools.map(pool => [pool.id, pool.ok, pool.previous.id]),
        [
          ['A', true, a.id],
          ['B', true, a.id],
        ]
      )
      for (const id of ['A', 'B']) {
        assert.equal(JSON.parse(xoB.xapis[id].pool.other_config['vdf:global.owner']).id, b.id)
      }
    } finally {
      pluginA.unload()
      pluginB.unload()
    }
  })

  test('importing its own export keeps the id, and replaces nothing', async () => {
    const { default: create } = await import('./index.mjs?xo-self')
    const xo = fakeXo()
    const plugin = create({ xo })
    await plugin.load()
    try {
      const before = (await xo.route('get', '/global')).result.instance
      await xo.configManagers.vdf.importer(JSON.parse(JSON.stringify(await xo.configManagers.vdf.exporter())))
      const status = (await xo.route('get', '/global')).result
      assert.deepEqual(status.instance, before)
      assert.equal(status.replaces, undefined)
    } finally {
      plugin.unload()
    }
  })

  test('an XO without the plugin loaded gets an identity of its own at import', async () => {
    const source = fakeStore({ instance: { id: 'xo-a', name: 'xo-a.example.org' }, global: { revision: 3 } })
    const target = fakeStore()
    await importStore(target, Object.fromEntries([...source.data.entries()]))
    const instance = await target.get('instance')
    assert.notEqual(instance.id, 'xo-a')
    assert.deepEqual((await target.get('replaces')).id, 'xo-a')
    assert.equal((await target.get('global')).revision, 3)
  })
})

// vdf#42: in XAPI, the plugin writes vdf:* keys of pool.other_config only
// (vdf:global.owner itself, vdf:policy* through the agent's publish), and
// asks the hosts' vdf plugin for nothing else that writes. It never writes
// host or network other_config or network tags. Its only VM write is
// the quarantine tag, one tag at a time.
describe('what the plugin writes in XAPI', () => {
  const sources = ['index.mjs', 'global.mjs', 'history.mjs', 'lifecycle.mjs', 'trace.mjs']

  // the VDF lock (vdf#41): a VIF's allowed addresses, and its vdf:locking key
  const VIF_WRITES = ['VIF.set_ipv4_allowed', 'VIF.set_ipv6_allowed']
  const VIF_KEY_WRITES = ['VIF.add_to_other_config', 'VIF.remove_from_other_config']
  // and reads the VIF back from XAPI, not from XO's lagging object, and
  // whether an SDN controller is registered (XO's objects don't hold it)
  const VIF_READS = ['VIF.get_record', 'SDN_controller.get_all', 'VIF.get_all_records', 'network.get_record']
  // the hosts XAPI could start a VM on, for the placement guard (vdf#141)
  const VM_READS = ['VM.get_possible_hosts', 'VM.get_tags']
  const VM_WRITES = ['VM.add_tags', 'VM.remove_tags']
  const POOL_CALLS = ['pool.get_other_config', 'pool.set_other_config', 'pool.remove_from_other_config']

  test('in the code: host.call_plugin, the owner key, VM quarantine and the VDF lock', async () => {
    const { readFile } = await import('node:fs/promises')
    for (const file of sources) {
      const code = await readFile(new URL(file, import.meta.url), 'utf8')
      for (const [, method, args] of code.matchAll(/\bxapi\.call\(\s*'([^']+)'([^)]*)\)/g)) {
        assert.ok(
          [
            'host.call_plugin',
            'host.get_all_records', // administrator VLAN checks need complete pool membership
            ...POOL_CALLS,
            ...VIF_WRITES,
            ...VIF_KEY_WRITES,
            ...VIF_READS,
            ...VM_READS,
            ...VM_WRITES,
          ].includes(method),
          `${file}: ${method}`
        )
        if (method === 'pool.set_other_config') {
          assert.equal(file, 'lifecycle.mjs')
          assert.equal(args, ', xapi.pool.$ref, next')
        }
        if (method === 'pool.remove_from_other_config') {
          assert.equal(args, ', xapi.pool.$ref, DISABLED_KEY')
        }
        if (VM_WRITES.includes(method)) {
          assert.equal(args, ', ref, QUARANTINE_TAG', file)
        }
        if (VIF_KEY_WRITES.includes(method)) {
          assert.match(args, /^, ref, VDF_LOCKING_KEY\b/, file)
        }
      }
      for (const [, key] of code.matchAll(/update_other_config\(\s*([^,\s]+)/g)) {
        assert.equal(key, 'OWNER_KEY', file)
      }
      assert.doesNotMatch(
        code.replaceAll(
          /'pool\.(set|remove_from)_other_config'|'VIF\.(add_to|remove_from)_other_config'|'VM\.(add|remove)_tags'/g,
          ''
        ),
        /\b(callAsync|set_other_config|add_to_other_config|remove_from_other_config|set_tags|add_tags|remove_tags|setField\w*|_setObjectProperties|setObjectProperties|editVm|editVif|editNetwork|editPool|editHost|set_locking_mode)\b/,
        file
      )
      assert.doesNotMatch(code, /xapi\.(host|network|VM|VIF)\b/, file)
    }
  })

  // every XAPI access of the plugin through every route: what it calls,
  // what it sets
  function watch(xo) {
    const seen = []
    for (const [id, xapi] of Object.entries(xo.xapis)) {
      const pool = new Proxy(xapi.pool, {
        get(target, key) {
          if (key === 'other_config') {
            return Object.freeze({ ...target.other_config })
          }
          if (key === 'update_other_config') {
            return (name, value) => {
              seen.push({ pool: id, write: `pool.other_config:${name}` })
              return target.update_other_config(name, value)
            }
          }
          return typeof target[key] === 'function' ? seen.push({ pool: id, unexpected: `pool.${key}` }) : target[key]
        },
        set(target, key) {
          seen.push({ pool: id, unexpected: `set pool.${String(key)}` })
          return true
        },
      })
      xo.xapis[id] = new Proxy(xapi, {
        get(target, key) {
          if (key === 'pool') {
            return pool
          }
          if (key === 'call') {
            return (method, ...args) => {
              seen.push({ pool: id, call: method, target: args[0], plugin: args[1], fn: args[2] })
              return target.call(method, ...args)
            }
          }
          return target[key]
        },
        set(target, key) {
          seen.push({ pool: id, unexpected: `set xapi.${String(key)}` })
          return true
        },
      })
    }
    return seen
  }

  test('through every route: vdf:* pool keys, VM quarantine and the VDF lock', async () => {
    const foreign = { 'xo:resource-set': 'x', 'memory-ratio-hvm': '0.25' }
    const vm = {
      id: 'vm-a1',
      type: 'VM',
      _xapiRef: 'OpaqueRef:vm-a1',
      name_label: 'web-1',
      $pool: 'A',
      power_state: 'Running',
      tags: ['vdf:role=web'],
      addresses: { '0/ipv4/0': '10.0.0.5' },
    }
    const xo = fakeXo({
      pools: { A: { otherConfig: foreign }, B: { otherConfig: foreign }, C: { otherConfig: foreign } },
      vms: [{ ...vm, $container: 'host-a' }],
      vifs: { 'vm-a1/vif0': { other_config: { 'xo:foreign': 'kept' } } },
      networks: { 'net-0': { $pool: 'A', _xapiRef: 'OpaqueRef:net-0' } },
      hosts: {
        'host-a': {
          $pool: 'A',
          otherConfig: {
            'vdf:status': JSON.stringify({
              heartbeat: new Date().toISOString(),
              heartbeatSec: 30,
              locking: { unlocked: 0, stale: 0, vdfLock: true, vdfLocked: 0, vdfEnforced: [], vdfUnenforced: [] },
            }),
          },
        },
      },
    })
    xo.xapis.C.pool.other_config['vdf:global.owner'] = '{"id":"other","name":"xo-other"}'
    const seen = watch(xo)
    const plugin = await loaded(xo)
    try {
      const policy = text(document())
      const global = { policy, scope: { all: true } }
      const pool = { id: 'A' }
      const routes = [
        ['get', '/info'],
        ['post', '/vifs/actions/check_locking', { body: { ids: ['vm-a1/vif0'] } }],
        ['post', '/global/actions/check', { body: global }],
        ['post', '/global/actions/publish', { body: { ...global, revision: 0 } }],
        ['get', '/global'],
        ['get', '/unenforced'],
        ['get', '/global/history'],
        ['get', '/global/history/{entry}', { params: { entry: '1' } }],
        ['get', '/pools/{id}/policy', { params: pool }],
        ['post', '/pools/{id}/actions/check_policy', { params: pool, body: { policy } }],
        ['post', '/pools/{id}/actions/publish_policy', { params: pool, body: { policy: text(document(80)) } }],
        ['post', SET_QUARANTINE, { params: pool, body: { vm: vm.id, quarantined: true } }],
        ['post', SET_QUARANTINE, { params: pool, body: { vm: vm.id, quarantined: false } }],
        ['get', '/pools/{id}/history', { params: pool }],
        ['get', '/pools/{id}/history/{entry}', { params: { id: 'A', entry: '1' } }],
        ['get', '/pools/{id}/stats', { params: pool }],
        ['get', '/pools/{id}/sdn_controller', { params: pool }],
        ['get', STRICT_ADMISSION, { params: { ...pool, network: 'net-0' } }],
        ['get', '/pools/{id}/rule-log', { params: pool }],
        ['get', '/pools/{id}/monitor', { params: pool }],
        ['post', '/pools/{id}/actions/take_over_global', { params: { id: 'C' }, body: { expectedOwner: 'other' } }],
        [
          'post',
          '/vifs/{id}/actions/vdf_lock',
          { params: { id: 'vm-a1/vif0' }, body: { ipv4: ['10.0.0.5'], ipv6: [] } },
        ],
        ['post', '/vifs/{id}/actions/vdf_unlock', { params: { id: 'vm-a1/vif0' }, body: { clear: true } }],
        // B leaves the scope: its global part and owner key go
        ['post', '/global/actions/publish', { body: { ...global, scope: { pools: ['A', 'C'] }, revision: 1 } }],
      ]
      for (const [method, endpoint, options] of routes) {
        await xo.route(method, endpoint, options)
      }
      const get = async () => (await xo.route('get', '/pools/{id}/policy', { params: pool })).result
      const {
        docId: expectedDocId,
        global: { revision },
      } = await get()
      assert.equal(
        (await xo.route('post', '/pools/{id}/actions/disable', { params: pool, body: { expectedDocId, revision } }))
          .result.ok,
        true
      )
      const {
        disabled: { id },
      } = await get()
      assert.equal(
        (await xo.route('post', '/pools/{id}/actions/restore', { params: pool, body: { id, revision } })).result.ok,
        true
      )
      // the placement guard, where XAPI picks the host (vdf#141)
      const [guard] = xo.placementGuards
      await guard.check({ operation: 'start', vm: { ...vm, power_state: 'Halted' }, host: undefined, pool })

      assert.deepEqual(
        seen.filter(entry => entry.unexpected),
        []
      )
      for (const entry of seen.filter(entry => entry.call !== undefined)) {
        if (POOL_CALLS.includes(entry.call)) {
          assert.equal(entry.target, 'OpaqueRef:A')
          if (entry.call === 'pool.set_other_config') {
            const { 'vdf:disabled': marker, 'vdf:global.owner': owner, ...rest } = entry.plugin
            assert.ok(JSON.parse(marker).id)
            assert.ok(JSON.parse(owner).id)
            assert.deepEqual(rest, foreign)
          }
          if (entry.call === 'pool.remove_from_other_config') {
            assert.equal(entry.plugin, 'vdf:disabled')
          }
          continue
        }
        if (VM_WRITES.includes(entry.call)) {
          assert.equal(entry.target, vm._xapiRef)
          assert.equal(entry.plugin, QUARANTINE_TAG)
          continue
        }
        if (entry.call === 'network.get_record' || entry.call === 'VIF.get_all_records') {
          assert.equal(entry.pool, 'A')
          assert.equal(entry.target, entry.call === 'network.get_record' ? 'OpaqueRef:net-0' : undefined)
          continue
        }
        if (entry.call.startsWith('VIF.')) {
          // the VDF lock's: on the VIF locked, its vdf:locking key only
          assert.ok([...VIF_WRITES, ...VIF_KEY_WRITES, ...VIF_READS].includes(entry.call), entry.call)
          assert.equal(entry.target, 'OpaqueRef:vm-a1/vif0')
          if (VIF_KEY_WRITES.includes(entry.call)) {
            assert.equal(entry.plugin, 'vdf:locking')
          }
          continue
        }
        // reads: whether an SDN controller is registered (vdf#41), the
        // hosts a VM could start on (vdf#141)
        if (entry.call === 'SDN_controller.get_all' || VM_READS.includes(entry.call)) {
          continue
        }
        assert.equal(entry.call, 'host.call_plugin')
        assert.equal(entry.plugin, 'vdf')
        assert.ok(
          ['check', 'simulate', 'publish', 'stats', 'rule_log', 'monitor', 'trace'].includes(entry.fn),
          entry.fn
        )
      }
      assert.deepEqual(xo.vifs['vm-a1/vif0'].other_config, { 'xo:foreign': 'kept' })
      assert.equal(xo.vifs['vm-a1/vif0'].lockingMode, 'network_default')
      const writes = seen.filter(entry => entry.write !== undefined).map(entry => entry.write)
      assert.ok(writes.length > 0)
      assert.ok(
        writes.every(write => write === 'pool.other_config:vdf:global.owner'),
        writes.join(', ')
      )
      // what the agent wrote on publish is vdf:policy*, the rest is as it was
      for (const id of ['A', 'B', 'C']) {
        const otherConfig = xo.xapis[id].pool.other_config
        for (const key of Object.keys(otherConfig).filter(key => !key.startsWith('vdf:'))) {
          assert.equal(otherConfig[key], foreign[key], `${id} ${key}`)
        }
        assert.deepEqual(
          Object.keys(otherConfig)
            .filter(key => !key.startsWith('vdf:'))
            .sort(),
          Object.keys(foreign).sort()
        )
      }
      assert.equal(xo.xapis.B.pool.other_config['vdf:global.owner'], undefined)
    } finally {
      plugin.unload()
    }
  })
})

// vdf#32, vdf#20: what changed in a pool without this XO. XO's cache of a
// pool follows XAPI's events, after a write returns: the fakes lag too.
describe('changes outside this XO', () => {
  const LAG = 20
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
  // the events of the writes made so far have arrived
  const settled = () => sleep(3 * LAG)
  const globalDocument = {
    groups: { web: { tags: ['vdf:role=web'] } },
    policies: [{ name: 'web', appliedTo: 'web', default: 'drop', ingress: [] }],
  }
  const publishGlobal = async (xo, revision = 0, doc = globalDocument) => {
    const { result } = await xo.route('post', '/global/actions/publish', {
      body: { policy: text(doc), scope: { all: true }, revision },
    })
    await settled()
    return result
  }
  const historyOf = async (xo, poolId = POOL) =>
    (await xo.route('get', '/pools/{id}/history', { params: { id: poolId } })).result.entries
  const outsideOf = async (xo, poolId = POOL) => (await historyOf(xo, poolId)).filter(entry => entry.outside)
  const policyOf = async (xo, poolId = POOL) =>
    (await xo.route('get', '/pools/{id}/policy', { params: { id: poolId } })).result
  // a sync pass once the events of the writes so far have arrived, then
  // the events of its own writes
  const pass = async plugin => {
    await settled()
    await plugin.syncNow()
    await settled()
  }

  test('a document written outside this XO is kept in the pool history, also while XO was stopped', async () => {
    const store = fakeStore()
    const before = text(document(22))
    const xo = fakeXo({ store, otherConfig: { 'vdf:policy': before }, lag: LAG })
    const plugin = await loaded(xo)
    try {
      // first sight: nothing to compare with
      await pass(plugin)
      assert.deepEqual(await historyOf(xo), [])
      assert.equal((await policyOf(xo)).outside, null)

      // vdf-agent publish, xe, another XO
      const outside = text(document(8080))
      xo.xapi.pool.other_config['vdf:policy'] = outside
      await pass(plugin)
      const entries = await historyOf(xo)
      assert.deepEqual(
        entries.map(entry => [entry.docId, entry.previousDocId, entry.publishedBy, entry.outside?.docChanged]),
        [[docId(outside), docId(before), null, true]]
      )
      assert.equal(entries[0].outside.sameIdentity, false)
      assert.equal((await policyOf(xo)).outside.current, true)

      // seen again: nothing new
      await pass(plugin)
      assert.equal((await historyOf(xo)).length, 1)

      // this XO's own publish is no outside change, whenever its event comes
      await xo.route('post', '/pools/{id}/actions/publish_policy', {
        params: { id: POOL },
        body: { policy: text(document(443)) },
      })
      await pass(plugin)
      const after = await historyOf(xo)
      assert.deepEqual(
        after.map(entry => entry.outside === undefined),
        [false, true]
      )
      assert.equal(after[1].previousDocId, docId(outside))
      assert.equal((await policyOf(xo)).outside.current, false)
    } finally {
      plugin.unload()
    }

    // a change made while this XO was stopped is seen at its first pass
    const whileStopped = text(document(25))
    const restarted = fakeXo({ store, otherConfig: { 'vdf:policy': whileStopped }, lag: LAG })
    const plugin2 = await loaded(restarted)
    try {
      await pass(plugin2)
      const last = (await historyOf(restarted)).at(-1)
      assert.equal(last.docId, docId(whileStopped))
      assert.equal(last.outside.docChanged, true)
    } finally {
      plugin2.unload()
    }
  })

  test("this XO's own global writes and claims are not outside changes", async () => {
    const xo = fakeXo({ pools: { A: {}, B: {} }, lag: LAG })
    const plugin = await loaded(xo)
    try {
      await pass(plugin)
      // the write, then the claim of the owner key, both lagging
      await publishGlobal(xo)
      await pass(plugin)
      // a member changes: every pool is written again
      await publishGlobal(xo, 1, { ...globalDocument, groups: { web: { tags: ['vdf:role=web'], ips: ['192.0.2.1'] } } })
      await pass(plugin)
      assert.deepEqual(await outsideOf(xo, 'A'), [])
      assert.deepEqual(await outsideOf(xo, 'B'), [])
      assert.equal(
        (await xo.route('get', '/global')).result.pools.some(pool => pool.outside !== undefined),
        false
      )
    } finally {
      plugin.unload()
    }
  })

  test("this XO's own pool publish adds one entry, not an outside one", async () => {
    const xo = fakeXo({ lag: LAG })
    const plugin = await loaded(xo)
    try {
      await pass(plugin)
      await xo.route('post', '/pools/{id}/actions/publish_policy', {
        params: { id: POOL },
        body: { policy: text(document(443)) },
      })
      await pass(plugin)
      const entries = await historyOf(xo)
      assert.deepEqual(
        entries.map(entry => [entry.publishedBy, entry.outside]),
        [['admin@example.org', undefined]]
      )
    } finally {
      plugin.unload()
    }
  })

  test('another XO taking the pool over is in the history, and in the global status', async () => {
    const xo = fakeXo({ pools: { A: {}, B: {} }, lag: LAG })
    const plugin = await loaded(xo)
    try {
      await publishGlobal(xo)
      await pass(plugin)
      xo.xapis.B.pool.other_config['vdf:global.owner'] = JSON.stringify({
        id: 'other',
        name: 'xo-b',
        since: '2026-10-26T12:00:00.000Z',
      })
      await pass(plugin)
      const { outside } = (await historyOf(xo, 'B')).at(-1)
      assert.deepEqual(
        [outside.ownerChanged, outside.docChanged, outside.owner.name, outside.sameIdentity],
        [true, false, 'xo-b', false]
      )
      const pools = (await xo.route('get', '/global')).result.pools
      assert.equal(pools.find(pool => pool.id === 'B').outside.owner.name, 'xo-b')
      assert.equal(pools.find(pool => pool.id === 'A').outside, undefined)
    } finally {
      plugin.unload()
    }
  })

  test('the owner key rewritten with this XO id by another writer: a copy of this XO', async () => {
    const xo = fakeXo({ lag: LAG })
    const plugin = await loaded(xo)
    try {
      await publishGlobal(xo)
      await pass(plugin)
      const { id, name } = (await xo.route('get', '/global')).result.instance
      xo.xapi.pool.other_config['vdf:global.owner'] = JSON.stringify({ id, name, since: '2026-10-26T12:00:00.000Z' })
      await pass(plugin)
      const [entry] = await outsideOf(xo)
      assert.deepEqual([entry.outside.ownerChanged, entry.outside.sameIdentity], [true, true])
    } finally {
      plugin.unload()
    }
  })

  test('vdf-agent publish on a pool this XO owns is no copy of this XO', async () => {
    const xo = fakeXo({ lag: LAG })
    const plugin = await loaded(xo)
    try {
      await publishGlobal(xo)
      await pass(plugin)
      // an administrator on the pool master: vdf-agent -policy local.json publish
      xo.xapi.pool.other_config['vdf:policy'] = text(document(8080))
      await pass(plugin)
      const outside = await outsideOf(xo)
      assert.equal(outside.length, 1)
      assert.deepEqual([outside[0].outside.globalChanged, outside[0].outside.sameIdentity], [true, false])
    } finally {
      plugin.unload()
    }
  })

  test('a copy of this XO writing other global groups: told apart once it recurs, counted once', async () => {
    const xo = fakeXo({ lag: LAG })
    const plugin = await loaded(xo)
    try {
      await publishGlobal(xo)
      await pass(plugin)
      // a cloned XO VM: same identity, other global groups
      const ours = xo.xapi.pool.other_config['vdf:policy']
      const theirs = JSON.parse(ours)
      theirs.groups['global:web'] = { tags: ['vdf:role=web'], ips: ['192.0.2.9'] }
      const copyWrites = () => (xo.xapi.pool.other_config['vdf:policy'] = text(theirs))

      copyWrites()
      await pass(plugin) // seen, and written back
      assert.equal(xo.xapi.pool.other_config['vdf:policy'], ours)
      assert.equal((await outsideOf(xo))[0].outside.sameIdentity, false)
      await pass(plugin) // this XO's own write back: nothing new
      copyWrites()
      await pass(plugin)

      const outsideEntries = await outsideOf(xo)
      assert.equal(outsideEntries.length, 1)
      assert.deepEqual(
        [
          outsideEntries[0].outside.sameIdentity,
          outsideEntries[0].outside.globalChanged,
          outsideEntries[0].outside.times,
        ],
        [true, true, 2]
      )
      const { outside } = await policyOf(xo)
      assert.equal(outside.sameIdentity, true)
      assert.equal(outside.current, false)
    } finally {
      plugin.unload()
    }
  })

  test("restoring this XO's own older export brings no outside change", async () => {
    const xo = fakeXo({ lag: LAG })
    const plugin = await loaded(xo)
    try {
      await publishGlobal(xo, 0, { ...globalDocument, policies: [{ ...globalDocument.policies[0], default: 'pass' }] })
      await pass(plugin)
      // a backup: the whole store, as the config manager exports it (it's
      // registered once per process, by the first test's plugin)
      const exported = { history: {} }
      for await (const { key, value } of xo.store.createReadStream()) {
        if (key.startsWith('history:')) {
          exported.history[key.slice('history:'.length)] = value
        } else {
          exported[key] = value
        }
      }
      await publishGlobal(xo, 1)
      await pass(plugin)
      // the administrator restores the backup
      await importStore(xo.store, exported)
      await plugin.reloadStore()
      await pass(plugin) // the older configuration written back
      await pass(plugin)
      assert.deepEqual(await outsideOf(xo), [])
    } finally {
      plugin.unload()
    }
  })

  const publishPool = (xo, port) =>
    xo.route('post', '/pools/{id}/actions/publish_policy', {
      params: { id: POOL },
      body: { policy: text(document(port)) },
    })

  test('two own writes land before either event arrives', async () => {
    const xo = fakeXo({ lag: 50 })
    const plugin = await loaded(xo)
    try {
      await plugin.syncNow()
      await publishPool(xo, 1)
      await publishPool(xo, 2)
      await sleep(150)
      await plugin.syncNow()
      assert.deepEqual(await outsideOf(xo), [])
      assert.equal((await historyOf(xo)).length, 2)
    } finally {
      plugin.unload()
    }
  })

  test('an event arrives after a later write, a pass in between', async () => {
    const lags = [30, 200]
    const xo = fakeXo({ lag: () => lags.shift() ?? 0 })
    const plugin = await loaded(xo)
    try {
      await plugin.syncNow()
      await publishPool(xo, 1) // event at +30
      await plugin.syncNow() // sees the old document
      await publishPool(xo, 2) // event at +200
      await sleep(80)
      await plugin.syncNow() // sees the first
      await sleep(250)
      await plugin.syncNow() // sees the second
      assert.deepEqual(await outsideOf(xo), [])
    } finally {
      plugin.unload()
    }
  })

  test('an outside writer restoring a document of this XO it never saw arrive', async () => {
    const xo = fakeXo({ lag: 20 })
    const plugin = await loaded(xo)
    try {
      await plugin.syncNow()
      await publishPool(xo, 1)
      const own = text(document(1))
      await sleep(40) // its event arrived, no pass yet
      xo.xapi.pool.other_config['vdf:policy'] = text(document(9999)) // outside, before XO looked
      await plugin.syncNow()
      const first = (await outsideOf(xo)).length
      xo.xapi.pool.other_config['vdf:policy'] = own // outside again: brings back XO's document
      await plugin.syncNow()
      assert.equal((await outsideOf(xo)).length, first + 1)
    } finally {
      plugin.unload()
    }
  })

  test('vdf-agent publish of the same local file, run again, is no copy of this XO', async () => {
    const xo = fakeXo({ lag: 20 })
    const plugin = await loaded(xo)
    const settle = () => sleep(60)
    try {
      await xo.route('post', '/global/actions/publish', {
        body: { policy: text(document(22)), scope: { all: true }, revision: 0 },
      })
      await settle()
      await plugin.syncNow()
      await settle()
      const local = text(document(8080)) // no global part
      for (let i = 0; i < 2; i++) {
        xo.xapi.pool.other_config['vdf:policy'] = local
        await settle()
        await plugin.syncNow() // seen, and XO writes its global part back
        await settle()
        await plugin.syncNow()
      }
      const last = (await outsideOf(xo)).at(-1)
      assert.deepEqual([last.outside.times, last.outside.sameIdentity], [2, false])
    } finally {
      plugin.unload()
    }
  })

  test('the seen records hold no document', async () => {
    const xo = fakeXo({ lag: LAG })
    const plugin = await loaded(xo)
    try {
      await publishGlobal(xo)
      await pass(plugin)
      const seen = xo.store.data.get(`seen:${POOL}`)
      assert.equal(seen.document, undefined)
      assert.equal(typeof seen.docId, 'string')
      assert.equal(typeof seen.globalId, 'string')
    } finally {
      plugin.unload()
    }
  })
})

// vdf#30: one XO governs the global configuration; a pool another XO owns
// still feeds members into this XO's pools
describe('members from a pool another XO owns', () => {
  test('are marked with that XO', async () => {
    const globalDocument = {
      groups: { web: { tags: ['vdf:role=web'] } },
      policies: [
        {
          name: 'web',
          appliedTo: 'web',
          default: 'drop',
          ingress: [{ id: 1, from: 'web', proto: 'tcp', ports: [80] }],
        },
      ],
    }
    const vm = (id, pool, ip) => ({
      id,
      name_label: id,
      $pool: pool,
      power_state: 'Running',
      tags: ['vdf:role=web'],
      addresses: { '0/ipv4/0': ip },
    })
    const xo = fakeXo({
      pools: { A: {}, B: { otherConfig: { 'vdf:global.owner': '{"id":"other","name":"xo-other"}' } } },
      vms: [vm('vm-a', 'A', '10.0.0.1'), vm('vm-b', 'B', '10.0.0.2')],
    })
    const plugin = await loaded(xo)
    try {
      await xo.route('post', '/global/actions/publish', {
        body: { policy: text(globalDocument), scope: { all: true }, revision: 0 },
      })
      const { members } = (await xo.route('get', '/global')).result
      assert.deepEqual(
        members.web.map(member => [member.vm, member.otherXo]),
        [
          ['vm-a', undefined],
          ['vm-b', 'xo-other'],
        ]
      )
      // one way: A gets B's member, B never gets this XO's policies
      assert.deepEqual(JSON.parse(xo.xapis.A.pool.other_config['vdf:policy']).groups['global:web'].ips, ['10.0.0.2'])
      assert.equal(xo.xapis.B.pool.other_config['vdf:policy'], undefined)
    } finally {
      plugin.unload()
    }
  })
})

// vdf#27: XO 6 warns, on a global publish, when a global default decides
// for a pool policy's; it needs each pool's own part
describe('global check', () => {
  test("returns each pool's own part, for the pools in scope", async () => {
    const own = {
      groups: { db: { tags: ['vdf:role=db'] } },
      policies: [{ name: 'db', appliedTo: 'db', default: 'pass', ingress: [] }],
    }
    const xo = fakeXo({ pools: { A: { otherConfig: { 'vdf:policy': text(own) } }, B: {} } })
    const plugin = await loaded(xo)
    try {
      const { result } = await xo.route('post', '/global/actions/check', {
        body: { policy: text(document()), scope: { pools: ['A'] } },
      })
      assert.equal(result.ok, true)
      const [a, b] = ['A', 'B'].map(id => result.pools.find(pool => pool.id === id))
      assert.deepEqual(a.own, own)
      assert.equal(b.skipped, true)
      assert.equal(b.own, undefined)
    } finally {
      plugin.unload()
    }
  })
})

const syncHistoryOf = async (xo, poolId = POOL) =>
  (await xo.route('get', '/pools/{id}/history', { params: { id: poolId } })).result.entries
const syncGlobalDocument = {
  groups: { web: { tags: ['vdf:role=web'] } },
  policies: [{ name: 'web', appliedTo: 'web', default: 'drop', ingress: [] }],
}
const publishSyncGlobal = (xo, revision = 0, doc = syncGlobalDocument) =>
  xo.route('post', '/global/actions/publish', { body: { policy: text(doc), scope: { all: true }, revision } })

describe("the global sync's writes in a pool's history (review)", () => {
  test('two writers alternating keep the real publishes in the history', async () => {
    const xo = fakeXo()
    const plugin = await loaded(xo)
    try {
      await plugin.syncNow()
      await xo.route('post', '/pools/{id}/actions/publish_policy', {
        params: { id: POOL },
        body: { policy: text(document(443)) },
      })
      await publishSyncGlobal(xo)
      await plugin.syncNow()
      const ours = xo.xapi.pool.other_config['vdf:policy']
      const theirs = JSON.parse(ours)
      theirs.groups['global:web'] = { tags: ['vdf:role=web'], ips: ['192.0.2.9'] }
      for (let i = 0; i < 60; i++) {
        xo.xapi.pool.other_config['vdf:policy'] = text(theirs) // the copy
        await plugin.syncNow() // seen, written back
        await plugin.syncNow() // its own write back seen
      }
      const entries = await syncHistoryOf(xo)
      const kinds = entries.map(e => (e.outside ? 'outside' : e.sync ? 'sync' : e.publishedBy ? 'publish' : 'initial'))
      const count = k => kinds.filter(x => x === k).length
      assert.equal(count('publish'), 1)
    } finally {
      plugin.unload()
    }
  })

  test('a real outside write between two sync writes splits them', async () => {
    const xo = fakeXo()
    const plugin = await loaded(xo)
    try {
      await plugin.syncNow()
      await publishSyncGlobal(xo)
      await plugin.syncNow()
      xo.xapi.pool.other_config['vdf:policy'] = text(document(8080)) // outside, no global part
      await plugin.syncNow() // seen, global part written back
      await publishSyncGlobal(xo, 1, {
        ...syncGlobalDocument,
        groups: { web: { tags: ['vdf:role=web'], ips: ['192.0.2.1'] } },
      })
      await plugin.syncNow()
      const entries = await syncHistoryOf(xo)
      assert.deepEqual(
        entries.map(e => (e.outside ? 'outside' : e.sync ? 'sync' : 'other')),
        ['sync', 'outside', 'sync']
      )
    } finally {
      plugin.unload()
    }
  })
})

// vdf#41: where XAPI refuses to lock (an SDN controller is registered), XO
// locks with VDF: the allowed addresses, then the vdf:locking key
describe('VDF lock', () => {
  const fresh = (locking, at = new Date()) => JSON.stringify({ heartbeat: at.toISOString(), heartbeatSec: 30, locking })
  const SUPPORTING = { unlocked: 0, stale: 0, vdfLock: true, vdfLocked: 0, vdfEnforced: [], vdfUnenforced: [] }
  const OLD = { unlocked: 1, stale: 0 }
  const appVm = (pool = POOL, host = 'host-1') => ({
    id: `vm-${pool}`,
    name_label: `app-${pool}`,
    $pool: pool,
    $container: host,
    power_state: 'Running',
    tags: ['vdf:role=web'],
    addresses: { '0/ipv4/0': '10.0.0.5', '0/ipv4/1': '10.0.0.99' },
  })
  const vifId = (pool = POOL) => `vm-${pool}/vif0`
  const ref = `OpaqueRef:${vifId()}`
  const supportingHost = { 'host-1': { $pool: POOL, otherConfig: { 'vdf:status': fresh(SUPPORTING) } } }
  const lockBody = { ipv4: ['10.0.0.5'], ipv6: ['2001:db8::5'] }
  const lock = (xo, options = {}) =>
    xo.route('post', '/vifs/{id}/actions/vdf_lock', { params: { id: vifId() }, body: lockBody, ...options })
  const unlock = (xo, body = {}, options = {}) =>
    xo.route('post', '/vifs/{id}/actions/vdf_unlock', { params: { id: vifId() }, body, ...options })
  // the writes, in order (reads left out)
  const vifCalls = xo =>
    xo.calls
      .filter(call => call.method !== undefined && call.method !== 'VIF.get_record')
      .map(call => [call.method, ...call.args])
  const withPlugin = async (xo, fn) => {
    const plugin = await loaded(xo)
    try {
      await fn(plugin)
    } finally {
      plugin.unload()
    }
  }

  test('says whether an SDN controller is registered on the pool, so XO 6 offers a VDF lock at once', async () => {
    for (const sdn of [[POOL], []]) {
      const xo = fakeXo({ vms: [appVm()], hosts: supportingHost, agent: { sdn } })
      await withPlugin(xo, async () => {
        const { result } = await xo.route('get', '/pools/{id}/sdn_controller', { params: { id: POOL } })
        assert.deepEqual(result, { registered: sdn.length > 0 })
      })
    }
  })

  test("sets the allowed addresses, then the key; locking_mode isn't touched", async () => {
    const xo = fakeXo({ vms: [appVm()], hosts: supportingHost })
    await withPlugin(xo, async () => {
      const { status, result } = await lock(xo)
      assert.equal(status, 200)
      // the agent's next round lists it: not enforced yet
      assert.deepEqual(result, { vif: vifId(), locking: 'vdf', ...lockBody, enforced: false })
      // the addresses first: the agent never enforces the previous ones under the key
      assert.deepEqual(vifCalls(xo), [
        ['VIF.set_ipv4_allowed', ref, ['10.0.0.5']],
        ['VIF.set_ipv6_allowed', ref, ['2001:db8::5']],
        ['VIF.add_to_other_config', ref, 'vdf:locking', 'locked'],
      ])
      assert.deepEqual(xo.allocations, [[vifId(), ['10.0.0.5', '2001:db8::5'], []]])
      const vif = xo.vifs[vifId()]
      assert.equal(vif.lockingMode, 'network_default')
      assert.deepEqual(vif.other_config, { 'vdf:locking': 'locked' })

      // a relock: the key is there already (XAPI says so), kept. The answer
      // says enforced only once the gate holds the new addresses
      const gate = allowed => ({
        'vdf:status': fresh({ ...SUPPORTING, vdfEnforced: [vifId()], vdfEnforcedAllowed: { [vifId()]: allowed } }),
      })
      xo.hosts['host-1'].otherConfig = gate(['10.0.0.6'])
      xo.calls.length = 0
      assert.equal((await lock(xo, { body: { ipv4: ['10.0.0.6'], ipv6: [] } })).result.enforced, true)
      xo.hosts['host-1'].otherConfig = gate(['10.0.0.5', '2001:db8::5'])
      assert.equal((await lock(xo, { body: { ipv4: ['10.0.0.6'], ipv6: [] } })).result.enforced, false)
      xo.calls.length = 0
      await lock(xo, { body: { ipv4: ['10.0.0.6'], ipv6: [] } })
      // the lists are what XAPI has: no setter (each re-runs
      // setup-vif-rules, a port re-add the agent's guard can't explain)
      assert.deepEqual(vifCalls(xo), [['VIF.add_to_other_config', ref, 'vdf:locking', 'locked']])
      assert.deepEqual(xo.xapiVif(vifId()).other_config, { 'vdf:locking': 'locked' })
    })
  })

  // XAPI re-runs setup-vif-rules on every setter call, changed or not: the
  // VIF's port deleted and re-added, which a call that changes nothing
  // leaves the agent's guard no event to explain
  test('sets only the lists that change', async () => {
    const xo = fakeXo({ vms: [appVm()], hosts: supportingHost })
    await withPlugin(xo, async () => {
      // IPv4 only, IPv6 empty already
      await lock(xo, { body: { ipv4: ['10.0.0.5'], ipv6: [] } })
      assert.deepEqual(vifCalls(xo), [
        ['VIF.set_ipv4_allowed', ref, ['10.0.0.5']],
        ['VIF.add_to_other_config', ref, 'vdf:locking', 'locked'],
      ])

      // the same lists, written otherwise: no setter
      xo.calls.length = 0
      xo.xapiVif(vifId()).ipv6_allowed = ['2001:db8::5']
      await lock(xo, { body: { ipv4: ['10.0.0.5'], ipv6: ['2001:DB8:0::5'] } })
      assert.deepEqual(vifCalls(xo), [['VIF.add_to_other_config', ref, 'vdf:locking', 'locked']])

      // IPv6 only changes; then IPv6 fails midway: nothing to undo but it
      xo.calls.length = 0
      await lock(xo, { body: { ipv4: ['10.0.0.5'], ipv6: ['2001:db8::6'] } })
      assert.deepEqual(vifCalls(xo).slice(0, 1), [['VIF.set_ipv6_allowed', ref, ['2001:db8::6']]])
    })

    const failing = fakeXo({
      vms: [appVm()],
      hosts: supportingHost,
      vifs: { [vifId()]: { allowedIpv4Addresses: ['10.0.0.5'] } },
      vifFault: method => (method === 'VIF.add_to_other_config' ? new Error('SESSION_INVALID') : undefined),
    })
    await withPlugin(failing, async () => {
      await assert.rejects(lock(failing, { body: { ipv4: ['10.0.0.5'], ipv6: ['2001:db8::6'] } }), /SESSION_INVALID/)
      // only what was written is undone: the IPv6 list, not the IPv4 one
      assert.deepEqual(vifCalls(failing), [
        ['VIF.set_ipv6_allowed', ref, ['2001:db8::6']],
        ['VIF.add_to_other_config', ref, 'vdf:locking', 'locked'],
        ['VIF.set_ipv6_allowed', ref, []],
      ])
    })
  })

  test('addresses: single, per family, canonical; checked before any write', async () => {
    const xo = fakeXo({ vms: [appVm()], hosts: supportingHost })
    await withPlugin(xo, async () => {
      const refused = [
        { ipv4: [], ipv6: [] },
        { ipv4: ['10.0.0.0/8'], ipv6: [] },
        { ipv4: [], ipv6: ['2001:db8::/64'] },
        { ipv4: ['2001:db8::5'], ipv6: [] },
        { ipv4: [], ipv6: ['10.0.0.5'] },
        { ipv4: [], ipv6: ['fe80::/64'] },
        { ipv4: [], ipv6: ['::ffff:10.0.0.5'] },
        { ipv4: [], ipv6: ['fe80::1%eth0'] },
        { ipv4: ['010.0.0.5'], ipv6: [] },
        { ipv4: ['0.0.0.0'], ipv6: [] },
        // loopback, multicast, broadcast, IPv4-compatible, unspecified
        { ipv4: ['127.0.0.1'], ipv6: [] },
        { ipv4: ['127.1.2.3'], ipv6: [] },
        { ipv4: ['224.0.0.251'], ipv6: [] },
        { ipv4: ['239.1.1.1'], ipv6: [] },
        { ipv4: ['255.255.255.255'], ipv6: [] },
        { ipv4: [], ipv6: ['::1'] },
        { ipv4: [], ipv6: ['::'] },
        { ipv4: [], ipv6: ['ff02::1'] },
        { ipv4: [], ipv6: ['FF05::2'] },
        { ipv4: [], ipv6: ['::10.0.0.5'] },
        { ipv4: [], ipv6: ['::a00:5'] },
        { ipv4: [5], ipv6: [] },
        { ipv4: '10.0.0.5', ipv6: [] },
      ]
      for (const body of refused) {
        const { status } = await lock(xo, { body })
        assert.equal(status, 422, JSON.stringify(body))
      }
      assert.deepEqual(vifCalls(xo), [])
      assert.deepEqual(xo.allocations, [])

      const { result } = await lock(xo, { body: { ipv4: ['10.0.0.5', '10.0.0.5'], ipv6: ['2001:DB8:0:0::5'] } })
      assert.deepEqual([result.ipv4, result.ipv6], [['10.0.0.5'], ['2001:db8::5']])

      // a link-local address the guest uses (random, stable-privacy): the
      // agent only lets its EUI-64 one through unlisted
      const linkLocal = await lock(xo, { body: { ipv4: ['10.0.0.5'], ipv6: ['FE80::1234', 'febf::1'] } })
      assert.equal(linkLocal.status, 200)
      assert.deepEqual(linkLocal.result.ipv6, ['fe80::1234', 'febf::1'])
    })
  })

  test('refused where no agent can enforce it, or XAPI decides', async () => {
    const hostWith = (otherConfig, fields) => ({ 'host-1': { $pool: POOL, otherConfig, ...fields } })
    const cases = [
      // an agent before VDF locks
      [hostWith({ 'vdf:status': fresh(OLD) }), {}, /doesn't support VDF locks/],
      // a stopped agent: its heartbeat is old, or from the future
      [hostWith({ 'vdf:status': fresh(SUPPORTING, new Date(Date.now() - 120e3)) }), {}, /isn't running/],
      [hostWith({ 'vdf:status': fresh(SUPPORTING, new Date(Date.now() + 300e3)) }), {}, /isn't running/],
      // a clean stop (SIGTERM): its status says so at once
      [
        hostWith({
          'vdf:status': JSON.stringify({ ...JSON.parse(fresh(SUPPORTING)), stopping: new Date().toISOString() }),
        }),
        {},
        /isn't running \(it stopped at/,
      ],
      // no heartbeat period: not the agent's own reading of fresh
      [
        hostWith({ 'vdf:status': JSON.stringify({ heartbeat: new Date().toISOString(), locking: SUPPORTING }) }),
        {},
        /isn't running/,
      ],
      // an agent with vdfLock but no vdfEnforced: too old to vouch for one
      [hostWith({ 'vdf:status': fresh({ ...SUPPORTING, vdfEnforced: undefined }) }), {}, /doesn't support VDF locks/],
      // no agent at all, a host not running, a host XO doesn't know
      [hostWith({}), {}, /isn't running/],
      [hostWith({ 'vdf:status': fresh(SUPPORTING) }, { power_state: 'Halted' }), {}, /isn't running/],
      [{}, {}, /isn't running/],
      // XAPI locks it already: relocked with XAPI; or it's disabled
      [hostWith({ 'vdf:status': fresh(SUPPORTING) }), { lockingMode: 'locked' }, /locked by XAPI/],
      [hostWith({ 'vdf:status': fresh(SUPPORTING) }), { lockingMode: 'disabled' }, /disabled/],
      // its network's default is disabled
      [hostWith({ 'vdf:status': fresh(SUPPORTING) }), { $network: 'net-quiet' }, /disabled/],
    ]
    for (const [hosts, vif, error] of cases) {
      const xo = fakeXo({
        vms: [appVm()],
        hosts,
        vifs: { [vifId()]: vif },
        networks: { 'net-quiet': { defaultIsLocked: true } },
      })
      await withPlugin(xo, async () => {
        const response = await lock(xo)
        assert.equal(response.status, 409)
        assert.match(response.result.error, error)
        assert.deepEqual(vifCalls(xo), [])
      })
    }
  })

  test("XAPI refusing midway: the VIF and XO's IP pools are left as they were", async () => {
    const previous = { allowedIpv4Addresses: ['10.0.0.4'], allowedIpv6Addresses: ['2001:db8::4'] }
    const invalid = Object.assign(new Error('INVALID_IP_ADDRESS_SPECIFIED(2001:db8::5)'), {
      code: 'INVALID_IP_ADDRESS_SPECIFIED',
    })
    const xo = fakeXo({
      vms: [appVm()],
      hosts: supportingHost,
      vifs: { [vifId()]: previous },
      vifFault: (method, [list]) => (method === 'VIF.set_ipv6_allowed' && list.length > 0 ? invalid : undefined),
    })
    await withPlugin(xo, async () => {
      await assert.rejects(lock(xo), /INVALID_IP_ADDRESS_SPECIFIED/)
      assert.deepEqual(vifCalls(xo), [
        ['VIF.set_ipv4_allowed', ref, ['10.0.0.5']],
        ['VIF.set_ipv6_allowed', ref, ['2001:db8::5']],
        // undone
        ['VIF.set_ipv4_allowed', ref, ['10.0.0.4']],
      ])
      const record = xo.xapiVif(vifId())
      assert.deepEqual(
        [record.ipv4_allowed, record.ipv6_allowed, record.other_config],
        [['10.0.0.4'], ['2001:db8::4'], {}]
      )
      assert.deepEqual(xo.allocations, [])
    })

    // the IP pools refusing (a resource set's quota): everything undone
    const quota = fakeXo({
      vms: [appVm()],
      hosts: supportingHost,
      vifs: { [vifId()]: previous },
      allocFault: () => new Error('limit reached'),
    })
    await withPlugin(quota, async () => {
      await assert.rejects(lock(quota), /limit reached/)
      const record = quota.xapiVif(vifId())
      assert.deepEqual(
        [record.ipv4_allowed, record.ipv6_allowed, record.other_config],
        [['10.0.0.4'], ['2001:db8::4'], {}]
      )
    })
  })

  test("XO's object lagging behind XAPI: decided and answered from XAPI's record", async () => {
    const xo = fakeXo({ vms: [appVm()], hosts: supportingHost })
    await withPlugin(xo, async () => {
      xo.vifEvents = false
      // XO's object says locked; XAPI doesn't have the key: it's added
      xo.vifs[vifId()].other_config = { 'vdf:locking': 'locked' }
      assert.equal((await lock(xo)).result.locking, 'vdf')
      assert.deepEqual(xo.xapiVif(vifId()).other_config, { 'vdf:locking': 'locked' })

      // XO's object says no key; XAPI has it: it's removed all the same
      xo.vifs[vifId()].other_config = {}
      xo.calls.length = 0
      assert.deepEqual((await unlock(xo)).result, { vif: vifId(), locking: 'unlocked', ...lockBody })
      assert.deepEqual(vifCalls(xo), [['VIF.remove_from_other_config', ref, 'vdf:locking']])
      assert.deepEqual(xo.xapiVif(vifId()).other_config, {})

      // another value of the key: replaced
      xo.xapiVif(vifId()).other_config = { 'vdf:locking': 'off' }
      await lock(xo)
      assert.deepEqual(xo.xapiVif(vifId()).other_config, { 'vdf:locking': 'locked' })
    })
  })

  test('a lock and an unlock at once: no half state, the last answer is what XAPI holds', async () => {
    for (const unlockFirst of [false, true]) {
      const xo = fakeXo({ vms: [appVm()], hosts: supportingHost })
      await withPlugin(xo, async () => {
        xo.vifEvents = false
        const answers = []
        const track = promise => promise.then(answer => answers.push(answer.result))
        const requests = [track(lock(xo)), track(unlock(xo))]
        await Promise.all(unlockFirst ? requests.reverse() : requests)
        const record = xo.xapiVif(vifId())
        // the lock's addresses always landed; the key is there or not
        assert.deepEqual([record.ipv4_allowed, record.ipv6_allowed], [lockBody.ipv4, lockBody.ipv6])
        assert.ok([undefined, 'locked'].includes(record.other_config['vdf:locking']))
        assert.equal(answers.at(-1).locking, record.other_config['vdf:locking'] === 'locked' ? 'vdf' : 'unlocked')
      })
    }
  })

  test('checks every PATCH field separately, and VDF lock/unlock only via operate on both objects', async () => {
    const user = { id: 'u1', permission: 'none' }
    const acls = [['u1', vifId(), 'operate']]
    const xo = fakeXo({ vms: [appVm()], hosts: supportingHost, acls })
    const actions = ['read', 'update:allowedIpv4Addresses']
    xo.getAclV2UserPrivileges = async () => actions.map(action => ({ resource: 'vif', action, effect: 'allow' }))
    const rights = async (viewer = user) =>
      (
        await xo.route('post', '/vifs/actions/check_locking', {
          user: viewer,
          body: { ids: [vifId(), vifId(), 'missing'] },
        })
      ).result.vifs
    await withPlugin(xo, async () => {
      const expected = {
        id: vifId(),
        networkId: 'net-0',
        poolId: POOL,
        vmId: appVm().id,
        mode: 'network_default',
        requested: false,
        ipv4: true,
        ipv6: false,
        lockingMode: false,
        vdf: false,
      }
      assert.deepEqual(await rights(), [expected])
      actions.push('update:allowedIpv6Addresses', 'update:lockingMode')
      assert.deepEqual(await rights(), [{ ...expected, ipv6: true, lockingMode: true }])
      acls.push(['u1', 'net-0', 'operate'])
      assert.deepEqual(await rights(), [{ ...expected, ipv6: true, lockingMode: true, vdf: true }])
      actions.shift()
      assert.deepEqual(await rights(), [])
      assert.deepEqual(await rights(ADMIN), [{ ...expected, ipv6: true, lockingMode: true, vdf: true }])
      assert.deepEqual(xo.calls, [])
      acls.pop()
      assert.equal((await lock(xo, { user })).status, 403)
      assert.equal((await unlock(xo, {}, { user })).status, 403)
    })
  })

  test('refuses a stale network at confirmation, during ACL lookup and before the XO event', async () => {
    const xo = fakeXo({ vms: [appVm()], hosts: supportingHost })
    await withPlugin(xo, async () => {
      assert.equal((await lock(xo, { body: { ...lockBody, expectedNetworkId: 'old' } })).status, 409)
      assert.equal((await unlock(xo, { clear: true, expectedNetworkId: 'old' })).status, 409)
      xo.xapiVif(vifId()).network = 'OpaqueRef:moved'
      assert.equal((await lock(xo)).status, 409)
      assert.equal((await unlock(xo)).status, 409)
      xo.xapiVif(vifId()).network = 'OpaqueRef:net-0'
      xo.hasPermissions = async () => {
        xo.vifs[vifId()] = { ...xo.vifs[vifId()], $network: 'other' }
        return true
      }
      assert.equal((await lock(xo, { user: { id: 'operator' } })).status, 409)
      assert.deepEqual(vifCalls(xo), [])
    })
  })

  test('never without operate on the interface and its network', async () => {
    const user = { id: 'u1', permission: 'none' }
    const xo = fakeXo({ vms: [appVm()], hosts: supportingHost, acls: [['u1', vifId(), 'operate']] })
    await withPlugin(xo, async () => {
      assert.equal((await lock(xo, { user })).status, 403)
      assert.equal((await unlock(xo, {}, { user })).status, 403)
      assert.deepEqual(vifCalls(xo), [])
    })
    const operator = fakeXo({
      vms: [appVm()],
      hosts: supportingHost,
      acls: [
        ['u1', vifId(), 'operate'],
        ['u1', 'net-0', 'operate'],
      ],
    })
    await withPlugin(operator, async () => {
      assert.equal((await lock(operator, { user })).status, 200)
    })
  })

  test('a halted VM: every host with a running agent must support it', async () => {
    const halted = { ...appVm(), power_state: 'Halted', $container: POOL }
    const hosts = {
      'host-1': { $pool: POOL, otherConfig: { 'vdf:status': fresh(SUPPORTING) } },
      'host-2': { $pool: POOL, otherConfig: { 'vdf:status': fresh(OLD) } },
      // a stopped agent's host doesn't count
      'host-3': { $pool: POOL, otherConfig: { 'vdf:status': fresh(OLD, new Date(Date.now() - 120e3)) } },
    }
    const xo = fakeXo({ vms: [halted], hosts })
    await withPlugin(xo, async () => {
      const refused = await lock(xo)
      assert.equal(refused.status, 409)
      assert.match(refused.result.error, /host-2/)
      xo.hosts['host-2'].otherConfig = { 'vdf:status': fresh(SUPPORTING) }
      assert.equal((await lock(xo)).status, 200)
    })
  })

  test('unlock removes the key first; the addresses stay unless cleared', async () => {
    const xo = fakeXo({
      vms: [appVm()],
      vifs: { [vifId()]: { allowedIpv4Addresses: ['10.0.0.5'], other_config: { 'vdf:locking': 'locked', x: 'y' } } },
    })
    await withPlugin(xo, async () => {
      // no agent needed to unlock
      assert.equal((await unlock(xo)).result.locking, 'unlocked')
      assert.deepEqual(vifCalls(xo), [['VIF.remove_from_other_config', ref, 'vdf:locking']])
      assert.deepEqual(xo.vifs[vifId()].other_config, { x: 'y' })
      assert.deepEqual(xo.vifs[vifId()].allowedIpv4Addresses, ['10.0.0.5'])

      xo.calls.length = 0
      await unlock(xo, { clear: true })
      // the key before the lists: an agent never enforces an empty list;
      // the IPv6 list is empty already: not set
      assert.deepEqual(vifCalls(xo), [
        ['VIF.remove_from_other_config', ref, 'vdf:locking'],
        ['VIF.set_ipv4_allowed', ref, []],
      ])

      // both empty: no setter at all
      xo.calls.length = 0
      await unlock(xo, { clear: true })
      assert.deepEqual(vifCalls(xo), [['VIF.remove_from_other_config', ref, 'vdf:locking']])
      assert.deepEqual(xo.allocations, [[vifId(), [], ['10.0.0.5']]])

      // a VIF XAPI locks keeps its addresses: it would be cut off
      xo.calls.length = 0
      xo.xapiVif(vifId()).locking_mode = 'locked'
      assert.equal((await unlock(xo, { clear: true })).status, 409)
      assert.deepEqual(vifCalls(xo), [])
    })
  })

  describe('trust across pools', () => {
    const globalDocument = {
      groups: { web: { tags: ['vdf:role=web'] } },
      policies: [{ name: 'web', appliedTo: 'web', default: 'drop', ingress: [{ id: 1, from: 'web', proto: 'tcp' }] }],
    }
    const ENFORCING = {
      ...SUPPORTING,
      vdfLocked: 1,
      vdfEnforced: [vifId('A')],
      vdfEnforcedAllowed: { [vifId('A')]: ['10.0.0.5'] },
    }
    const setup = vm =>
      fakeXo({
        pools: { A: {}, B: {} },
        vms: [vm],
        vifs: { [vifId('A')]: { allowedIpv4Addresses: ['10.0.0.5'], other_config: { 'vdf:locking': 'locked' } } },
        hosts: {
          'host-1': { $pool: 'A', otherConfig: { 'vdf:status': fresh(ENFORCING) } },
          'host-2': { $pool: 'A', otherConfig: { 'vdf:status': fresh(OLD) } },
        },
      })
    const publish = xo =>
      xo.route('post', '/global/actions/publish', {
        body: { policy: text(globalDocument), scope: { all: true }, revision: 0 },
      })
    const ipsInB = xo => JSON.parse(xo.xapis.B.pool.other_config['vdf:policy']).groups['global:web'].ips
    const member = async xo => (await xo.route('get', '/global')).result.members.web[0]

    test("another pool's member is trusted while its host's agent lists the lock as enforced", async () => {
      const xo = setup(appVm('A'))
      await withPlugin(xo, async plugin => {
        await publish(xo)
        assert.deepEqual(ipsInB(xo), ['10.0.0.5'])
        assert.equal((await member(xo)).trusted, true)

        const states = [
          // not listed (just locked, or hot-plugged): not trusted yet
          fresh({ ...ENFORCING, vdfEnforced: [] }),
          // the agent reports it can't enforce this one
          fresh({ ...ENFORCING, vdfEnforced: [], vdfUnenforced: [vifId('A')] }),
          // a malformed list
          fresh({ ...ENFORCING, vdfEnforced: vifId('A') }),
          // its gate still enforces the previous address, or says nothing of it
          fresh({ ...ENFORCING, vdfEnforcedAllowed: { [vifId('A')]: ['10.0.0.4'] } }),
          fresh({ ...ENFORCING, vdfEnforcedAllowed: {} }),
          // the agent stopped, or its heartbeat is from the future
          fresh(ENFORCING, new Date(Date.now() - 120e3)),
          fresh(ENFORCING, new Date(Date.now() + 300e3)),
          // an agent before VDF locks
          fresh(OLD),
        ]
        for (const status of states) {
          xo.hosts['host-1'].otherConfig = { 'vdf:status': status }
          await plugin.syncNow()
          assert.equal((await member(xo)).trusted, false, status)
          assert.deepEqual(ipsInB(xo), ['10.0.0.5', '10.0.0.99'])
        }

        xo.hosts['host-1'].otherConfig = { 'vdf:status': fresh(ENFORCING) }
        await plugin.syncNow()
        assert.equal((await member(xo)).trusted, true)
        assert.deepEqual(ipsInB(xo), ['10.0.0.5'])

        // the host stops: its status stays fresh for a while, it enforces nothing
        xo.hosts['host-1'].power_state = 'Halted'
        await plugin.syncNow()
        assert.equal((await member(xo)).trusted, false)
      })
    })

    test('a VM moving hosts: trusted as its new host says', async () => {
      const vm = appVm('A')
      const xo = setup(vm)
      await withPlugin(xo, async plugin => {
        await publish(xo)
        assert.equal((await member(xo)).trusted, true)
        // onto a host whose (older) agent doesn't list it
        vm.$container = 'host-2'
        await plugin.syncNow()
        assert.equal((await member(xo)).trusted, false)
        // onto a host XO doesn't know
        vm.$container = 'host-9'
        await plugin.syncNow()
        assert.equal((await member(xo)).trusted, false)
        vm.$container = 'host-1'
        await plugin.syncNow()
        assert.equal((await member(xo)).trusted, true)
      })
    })

    test('a pool XO loses keeps the trust its members last had (fail static)', async () => {
      const xo = setup(appVm('A'))
      await withPlugin(xo, async () => {
        await publish(xo)
        xo.disconnect('A')
        const last = await member(xo)
        assert.equal(last.stale, true)
        assert.equal(last.trusted, true)
        assert.deepEqual(ipsInB(xo), ['10.0.0.5'])
      })
    })
  })
})

describe('vdf: tags changed outside XO (vdf#141)', () => {
  const vm = () => ({ id: 'vm-1', $pool: POOL, name_label: 'web-1', tags: [], power_state: 'Halted' })
  // as xo-server's reserved-tags mixin emits it
  const tagChange = ({ outsideXo = true, tag = 'vdf:quarantine', change = 'remove' } = {}) => ({
    objectId: 'vm-1',
    objectType: 'VM',
    poolId: POOL,
    tag,
    change,
    ...(outsideXo ? {} : { userId: 'admin' }),
    outsideXo,
    timestamp: Date.parse('2026-11-12T10:00:00Z'),
  })
  // the plugin records on its own: until it's done
  const settled = () => new Promise(resolve => setImmediate(resolve))
  const historyOf = async xo => (await xo.route('get', '/pools/{id}/history', { params: { id: POOL } })).result
  const liftedOf = async xo =>
    (await xo.route('get', '/pools/{id}/policy', { params: { id: POOL } })).result.quarantineLifted
  const withPlugin = async (xo, fn) => {
    const plugin = await loaded(xo)
    try {
      await fn(plugin)
    } finally {
      plugin.unload()
    }
  }

  test("a change outside XO is in the pool's history, beside its versions", async () => {
    const xo = fakeXo({ vms: [vm()] })
    const recorded = {
      seenAt: '2026-11-12T10:00:00.000Z',
      object: { id: 'vm-1', type: 'VM', name: 'web-1' },
      outsideXo: true,
    }
    await withPlugin(xo, async () => {
      xo.events.emit('xo:reservedTagChanged', tagChange({ tag: 'vdf:role=app', change: 'add' }))
      xo.events.emit('xo:reservedTagChanged', tagChange())
      await settled()
      const { entries, tagChanges } = await historyOf(xo)
      assert.deepEqual(entries, [])
      assert.deepEqual(tagChanges, [
        { id: 1, ...recorded, tag: 'vdf:role=app', change: 'added' },
        { id: 2, ...recorded, tag: 'vdf:quarantine', change: 'removed' },
      ])
    })

    // unloaded: no longer followed
    xo.events.emit('xo:reservedTagChanged', tagChange())
    await settled()
    assert.equal(xo.store.data.get(`tag-changes:${POOL}`).length, 2)
  })

  test('a change made through XO is not', async () => {
    const xo = fakeXo({ vms: [vm()] })
    await withPlugin(xo, async () => {
      xo.events.emit('xo:reservedTagChanged', tagChange({ outsideXo: false }))
      await settled()
      assert.deepEqual((await historyOf(xo)).tagChanges, [])
      assert.deepEqual(await liftedOf(xo), [])
    })
  })

  test('a quarantine lifted outside XO is an alert until the VM is quarantined again, through XO or not', async () => {
    for (const outsideXo of [false, true]) {
      const xo = fakeXo({ vms: [vm()] })
      await withPlugin(xo, async () => {
        xo.events.emit('xo:reservedTagChanged', tagChange({ tag: 'vdf:role=app' }))
        await settled()
        assert.deepEqual(await liftedOf(xo), [])

        xo.events.emit('xo:reservedTagChanged', tagChange())
        await settled()
        const [alert, ...others] = await liftedOf(xo)
        assert.deepEqual(others, [])
        assert.equal(alert.id, 2)
        assert.deepEqual(alert.object, { id: 'vm-1', type: 'VM', name: 'web-1' })
        assert.equal(alert.seenAt, '2026-11-12T10:00:00.000Z')

        // quarantined again
        xo.events.emit('xo:reservedTagChanged', {
          ...tagChange({ outsideXo, change: 'add' }),
          timestamp: Date.parse('2026-11-12T10:05:00Z'),
        })
        await settled()
        assert.deepEqual(await liftedOf(xo), [])
        const { tagChanges } = await historyOf(xo)
        assert.deepEqual(tagChanges[1], {
          ...alert,
          resolution: 'requarantined',
          resolvedAt: '2026-11-12T10:05:00.000Z',
        })
        // only changes outside XO are listed
        assert.equal(tagChanges.length, outsideXo ? 3 : 2)

        // lifted again through XO: not reopened
        xo.events.emit('xo:reservedTagChanged', tagChange({ outsideXo: false }))
        await settled()
        assert.deepEqual(await liftedOf(xo), [])
      })
    }
  })

  test('an alert is acknowledged with the firewall quarantine:remove privilege, not quarantine:add', async () => {
    const lifter = { id: 'dave', email: 'dave@example.org', permission: 'none' }
    const quarantiner = { id: 'erin', email: 'erin@example.org', permission: 'none' }
    const xo = fakeXo({
      vms: [vm()],
      privileges: [
        ['dave', POOL, 'quarantine:remove'],
        ['erin', POOL, 'quarantine:add'],
      ],
    })
    const acknowledge = (entry, user) =>
      xo.route('post', '/pools/{id}/actions/acknowledge_quarantine_lifted', {
        params: { id: POOL },
        body: { entry },
        user,
      })
    await withPlugin(xo, async () => {
      xo.events.emit('xo:reservedTagChanged', tagChange())
      await settled()
      const [alert] = await liftedOf(xo)

      const refused = await acknowledge(alert.id, quarantiner)
      assert.equal(refused.status, 403)
      assert.equal(
        refused.result.error,
        'this needs the firewall quarantine:remove privilege on the pool, or the administrate permission on it'
      )
      assert.deepEqual(await liftedOf(xo), [alert])

      const { status, result } = await acknowledge(alert.id, lifter)
      assert.equal(status, 200)
      assert.equal(result.resolution, 'acknowledged')
      assert.equal(result.resolvedBy, 'dave@example.org')
      assert.deepEqual(await liftedOf(xo), [])
    })
  })

  test('an alert is acknowledged by a user with administrate on the pool, for good', async () => {
    const bob = { id: 'bob', email: 'bob@example.org', permission: 'none' }
    const viewer = { id: 'carol', email: 'carol@example.org', permission: 'none' }
    const xo = fakeXo({
      vms: [vm()],
      acls: [
        ['bob', POOL, 'administrate'],
        ['carol', POOL, 'view'],
      ],
    })
    const acknowledge = (entry, user) =>
      xo.route('post', '/pools/{id}/actions/acknowledge_quarantine_lifted', {
        params: { id: POOL },
        body: { entry },
        user,
      })
    await withPlugin(xo, async () => {
      xo.events.emit('xo:reservedTagChanged', tagChange({ tag: 'vdf:role=app' }))
      xo.events.emit('xo:reservedTagChanged', tagChange())
      await settled()
      const [alert] = await liftedOf(xo)

      // not without the right
      assert.equal((await acknowledge(alert.id, viewer)).status, 403)
      assert.deepEqual(await liftedOf(xo), [alert])

      // only such an alert
      assert.equal((await acknowledge(1, bob)).status, 404)
      assert.equal((await acknowledge(9, bob)).status, 404)

      const before = Date.now()
      const { status, result } = await acknowledge(alert.id, bob)
      assert.equal(status, 200)
      assert.equal(result.resolution, 'acknowledged')
      assert.equal(result.resolvedBy, 'bob@example.org')
      assert.ok(Date.parse(result.resolvedAt) >= before && Date.parse(result.resolvedAt) <= Date.now())
      assert.deepEqual((await historyOf(xo)).tagChanges[1], result)
      assert.deepEqual(await liftedOf(xo), [])

      // quarantined, then lifted again through XO: not reopened; acknowledged again: unchanged
      xo.events.emit('xo:reservedTagChanged', tagChange({ outsideXo: false, change: 'add' }))
      xo.events.emit('xo:reservedTagChanged', tagChange({ outsideXo: false }))
      await settled()
      assert.deepEqual(await liftedOf(xo), [])
      assert.deepEqual((await acknowledge(alert.id, ADMIN)).result, result)
    })
  })

  // as xo-server's reserved-tags mixin emits it
  const stripped = (userId = 'alice') => ({
    vmId: 'vm-2',
    vmName: 'web-1-copy',
    poolId: POOL,
    tags: ['vdf:role=app'],
    userId,
    timestamp: Date.parse('2026-11-12T11:00:00Z'),
  })

  test('the tags a new VM did not inherit are in the same list, as a kind of their own', async () => {
    const alice = { id: 'alice', email: 'alice@example.org', permission: 'none' }
    const xo = fakeXo({ vms: [vm()], users: [ADMIN, alice] })
    await withPlugin(xo, async () => {
      xo.events.emit('xo:reservedTagChanged', tagChange())
      xo.events.emit('xo:reservedTagsStripped', stripped())
      // a user deleted since: their id
      xo.events.emit('xo:reservedTagsStripped', stripped('gone'))
      await settled()
      const [outside, notInherited, byGone] = (await historyOf(xo)).tagChanges
      assert.equal(outside.tag, 'vdf:quarantine')
      const entry = {
        kind: 'notInherited',
        seenAt: '2026-11-12T11:00:00.000Z',
        object: { id: 'vm-2', type: 'VM', name: 'web-1-copy' },
        tags: ['vdf:role=app'],
      }
      assert.deepEqual(notInherited, { id: 2, ...entry, createdBy: 'alice@example.org' })
      assert.deepEqual(byGone, { id: 3, ...entry, createdBy: 'gone' })
      // not a change outside XO: no alarm from it
      assert.deepEqual(
        (await liftedOf(xo)).map(alarm => alarm.id),
        [1]
      )
    })

    // unloaded: no longer followed
    xo.events.emit('xo:reservedTagsStripped', stripped())
    await settled()
    assert.equal(xo.store.data.get(`tag-changes:${POOL}`).length, 3)
  })

  test('entries written before kinds existed still read as changes outside XO', async () => {
    const old = {
      id: 7,
      seenAt: '2026-11-12T09:00:00.000Z',
      object: { id: 'vm-1', type: 'VM', name: 'web-1' },
      tag: 'vdf:quarantine',
      change: 'removed',
      outsideXo: true,
    }
    const xo = fakeXo({ vms: [vm()], store: fakeStore({ [`tag-changes:${POOL}`]: [old] }) })
    await withPlugin(xo, async () => {
      xo.events.emit('xo:reservedTagsStripped', stripped('admin'))
      await settled()
      const { tagChanges } = await historyOf(xo)
      assert.deepEqual(tagChanges[0], old)
      assert.deepEqual(
        tagChanges.map(entry => [entry.id, entry.kind]),
        [
          [7, undefined],
          [8, 'notInherited'],
        ]
      )
      assert.deepEqual(
        (await liftedOf(xo)).map(alarm => alarm.id),
        [7]
      )
    })
  })
})

// vdf#141 follow-up: a VM the firewall protects doesn't start on, or move
// to, a host whose agent can't enforce (xo-server's placement guards)
describe('hosts that can enforce', () => {
  const POLICY = text(document())
  // what a host's agent writes, `fields` over a current status enforcing `policy`
  const status = (fields = {}, policy = POLICY) =>
    JSON.stringify({
      heartbeat: new Date().toISOString(),
      heartbeatSec: 600,
      published: docId(policy),
      doc: docId(policy),
      ...fields,
    })
  const hostIn = (poolId, vdfStatus, fields = {}) => ({
    $pool: poolId,
    otherConfig: vdfStatus === undefined ? {} : { 'vdf:status': vdfStatus },
    ...fields,
  })
  const HOSTS = {
    'h-ok': hostIn(POOL, status()),
    'h-none': hostIn(POOL, undefined),
    'h-stale': hostIn(POOL, status({ heartbeat: '2026-11-01T00:00:00.000Z' })),
  }
  const vmWith = (id, tags, fields = {}) => ({
    id,
    name_label: id,
    $pool: POOL,
    power_state: 'Halted',
    tags,
    _xapiRef: `OpaqueRef:${id}`,
    ...fields,
  })
  const WEB = vmWith('web', ['vdf:role=web'])
  const PLAIN = vmWith('plain', ['web'])
  const QUARANTINED = vmWith('quarantined', ['vdf:quarantine'])
  const NETWORKS = {
    'net-0': {},
    'net-u': { tags: ['vdf:unprotected'] },
    'net-b': {},
    'net-bu': { tags: ['vdf:unprotected'] },
  }

  function setUp({
    pools = { [POOL]: { otherConfig: { 'vdf:policy': POLICY } } },
    hosts = HOSTS,
    vms = [],
    ...rest
  } = {}) {
    const xo = fakeXo({ pools, hosts, vms, networks: NETWORKS, ...rest })
    const pool = id => ({ id, type: 'pool', name_label: `Pool ${id}` })
    const check = context => [...xo.placementGuards][0].check({ operation: 'start', pool: pool(POOL), ...context })
    return { xo, check, pool }
  }

  test('registers its guard while loaded, and removes it once unloaded', async () => {
    const { xo } = setUp()
    const plugin = await loaded(xo)
    assert.equal(xo.placementGuards.size, 1)
    const [guard] = xo.placementGuards
    assert.equal(guard.name, 'firewall')
    assert.equal(guard.bypassRight, 'XO administrators and users with the firewall publish privilege on the pool')
    // its alert's route says what it lists: not how the VMs got there, not a rejecting agent
    const { description } = xo.routes.find(route => route.endpoint === '/unenforced')
    assert.match(description, /missing .*stopped or stale/)
    assert.doesNotMatch(description, /outside XO|bypassFirewallCheck|rejecting the published policy/)
    plugin.unload()
    assert.equal(xo.placementGuards.size, 0)
  })

  test('requires an exact current receipt for protected placements across XO operations', async () => {
    const revision = 'b'.repeat(32)
    const marker = revision + '.' + createHash('sha256').update(POLICY).digest('hex')
    const fields = { desiredRevision: revision, appliedRevision: revision }
    const hosts = { good: hostIn(POOL, status(fields)) }
    for (const [id, delta] of Object.entries({
      old: { appliedRevision: 'old' },
      applying: { applying: 'doc' },
      reject: { rejected: 'bad' },
      bad: { errors: ['bridge'] },
      waiting: { handoffWaiting: true },
      shadow: { shadowed: [{}] },
    })) {
      hosts[id] = hostIn(POOL, status({ ...fields, ...delta }))
    }
    const { xo, check } = setUp({
      pools: { [POOL]: { otherConfig: { 'vdf:policy': POLICY, 'vdf:publication': marker } } },
      hosts,
      vms: [WEB, PLAIN],
    })
    const plugin = await loaded(xo)
    try {
      for (const operation of ['start', 'resume', 'recoveryStart', 'migrate']) {
        assert.equal(await check({ operation, vm: WEB, host: xo.hosts.good }), undefined)
        for (const id of Object.keys(hosts).filter(id => id !== 'good')) {
          assert.match((await check({ operation, vm: WEB, host: xo.hosts[id] })).reason, /not confirmed revision/)
          assert.equal(await check({ operation, vm: PLAIN, host: xo.hosts[id] }), undefined)
        }
      }
    } finally {
      plugin.unload()
    }
  })

  test('refuses a protected VM on a host whose agent is missing or stuck, not one that rejected the policy', async () => {
    const rejecting = hostIn(POOL, status({ doc: 'older', rejected: 'unknown tier' }))
    const { xo, check } = setUp({ hosts: { ...HOSTS, 'h-rejecting': rejecting }, vms: [WEB] })
    const plugin = await loaded(xo)
    try {
      assert.equal(await check({ vm: WEB, host: xo.hosts['h-ok'] }), undefined)
      assert.deepEqual(await check({ vm: WEB, host: xo.hosts['h-none'] }), {
        host: xo.hosts['h-none'],
        reason: 'no firewall agent on host "h-none"',
      })
      assert.equal(
        (await check({ vm: WEB, host: xo.hosts['h-stale'] })).reason,
        'the firewall agent on host "h-stale" has not reported since 2026-11-01T00:00:00.000Z'
      )
      // it keeps enforcing its last valid policy (a forced publish, vdf#2)
      assert.equal(await check({ vm: WEB, host: xo.hosts['h-rejecting'] }), undefined)
    } finally {
      plugin.unload()
    }
  })

  test("doesn't refuse a VM it doesn't protect, nor a host it doesn't know to be broken", async () => {
    const onlyUnprotected = vmWith('storage', ['vdf:role=web', 'vdf:quarantine'], { VIFs: ['storage/vif0'] })
    const halted = hostIn(POOL, undefined, { power_state: 'Halted' })
    const { xo, check } = setUp({
      hosts: { ...HOSTS, 'h-halted': halted },
      vms: [PLAIN, onlyUnprotected, WEB],
      vifs: { 'storage/vif0': { $network: 'net-u' } },
    })
    const plugin = await loaded(xo)
    try {
      // no policy applies to it
      assert.equal(await check({ vm: PLAIN, host: xo.hosts['h-none'] }), undefined)
      // its only interface on a vdf:unprotected network
      assert.equal(await check({ vm: onlyUnprotected, host: xo.hosts['h-none'] }), undefined)
      // XAPI refuses a halted host itself
      assert.equal(await check({ vm: WEB, host: xo.hosts['h-halted'] }), undefined)
      // a pool XO isn't connected to
      xo.disconnect(POOL)
      assert.equal(await check({ vm: WEB, host: xo.hosts['h-none'] }), undefined)
    } finally {
      plugin.unload()
    }
  })

  test('throws nothing for a VM without interfaces, a network XO lost, nothing published, a global configuration without document', async () => {
    const noVifs = vmWith('no-vifs', ['vdf:quarantine'], { VIFs: [] })
    const lostNetwork = vmWith('lost', ['vdf:quarantine'], { VIFs: ['lost/vif0'] })
    const { xo, check } = setUp({
      pools: { [POOL]: {} },
      vms: [noVifs, lostNetwork, WEB],
      vifs: { 'lost/vif0': { $network: 'net-gone' } },
      store: fakeStore({ global: { revision: 3, scope: { all: true } } }),
    })
    const plugin = await loaded(xo)
    try {
      for (const host of [xo.hosts['h-none'], undefined]) {
        // nothing to filter
        assert.equal(await check({ vm: noVifs, host }), undefined)
        // nothing published: a group protects nothing
        assert.equal(await check({ vm: WEB, host }), undefined)
        // its network unknown: an untagged one, the quarantine holds
        assert.match((await check({ vm: lostNetwork, host })).reason, /no firewall agent on host "h-none"/)
      }
      assert.deepEqual((await xo.route('get', '/unenforced')).result, { pools: [] })
    } finally {
      plugin.unload()
    }
  })

  test('protects a quarantined VM even where nothing is published', async () => {
    const { xo, check } = setUp({ pools: { [POOL]: {} }, vms: [QUARANTINED, WEB] })
    const plugin = await loaded(xo)
    try {
      assert.equal(
        (await check({ vm: QUARANTINED, host: xo.hosts['h-none'] })).reason,
        'no firewall agent on host "h-none"'
      )
      assert.equal(await check({ vm: WEB, host: xo.hosts['h-none'] }), undefined)
    } finally {
      plugin.unload()
    }
  })

  test("protects the members of the global configuration's groups in the pools in its scope", async () => {
    const global = {
      revision: 1,
      document: {
        groups: { db: { tags: ['vdf:role=db'] } },
        policies: [{ name: 'db', appliedTo: 'db', default: 'drop' }],
      },
      scope: { all: true },
    }
    const db = vmWith('db', ['vdf:role=db'])
    const { xo, check } = setUp({ pools: { [POOL]: {} }, vms: [db], store: fakeStore({ global }) })
    const plugin = await loaded(xo)
    try {
      assert.equal((await check({ vm: db, host: xo.hosts['h-none'] })).reason, 'no firewall agent on host "h-none"')
    } finally {
      plugin.unload()
    }
  })

  test('without a host, refuses if any enabled host XAPI could pick cannot enforce, and names those that can', async () => {
    const disabled = hostIn(POOL, undefined, { enabled: false })
    const { xo, check } = setUp({ hosts: { ...HOSTS, 'h-disabled': disabled }, vms: [WEB] })
    const plugin = await loaded(xo)
    try {
      assert.deepEqual(await check({ vm: WEB, host: undefined }), {
        reason:
          'XAPI could pick a host where the firewall can\'t protect it: no firewall agent on host "h-none"; the firewall agent on host "h-stale" has not reported since 2026-11-01T00:00:00.000Z (pick a host where it can: "h-ok")',
      })
      assert.deepEqual(
        xo.calls.filter(call => call.method === 'VM.get_possible_hosts'),
        [{ pool: POOL, method: 'VM.get_possible_hosts', args: ['OpaqueRef:web'] }]
      )
    } finally {
      plugin.unload()
    }
  })

  test('without a host, lets through what XAPI can only start on hosts that enforce, and checks them all if XAPI cannot tell', async () => {
    const { xo, check } = setUp({ vms: [WEB], agent: { possibleHosts: { 'OpaqueRef:web': ['OpaqueRef:h-ok'] } } })
    const plugin = await loaded(xo)
    try {
      assert.equal(await check({ vm: WEB, host: undefined }), undefined)
    } finally {
      plugin.unload()
    }

    const failing = setUp({ vms: [WEB], agent: { possibleHosts: false } })
    const plugin2 = await loaded(failing.xo)
    try {
      assert.match((await failing.check({ vm: WEB, host: undefined })).reason, /h-none.*h-stale/)
    } finally {
      plugin2.unload()
    }
  })

  test("decides a migration to another pool on that pool's policy and the networks it maps", async () => {
    const pools = { [POOL]: {}, B: { otherConfig: { 'vdf:policy': POLICY } } }
    const hosts = { 'b-none': hostIn('B', undefined) }
    const running = { ...WEB, power_state: 'Running' }
    const { xo, check, pool } = setUp({ pools, hosts, vms: [running] })
    const plugin = await loaded(xo)
    try {
      const migrate = vifNetworks =>
        check({ operation: 'migrate', vm: running, host: xo.hosts['b-none'], pool: pool('B'), vifNetworks })
      assert.equal((await migrate(undefined)).reason, 'no firewall agent on host "b-none"')
      assert.equal((await migrate({ 'web/vif0': 'net-b' })).reason, 'no firewall agent on host "b-none"')
      // onto a network the firewall leaves out there
      assert.equal(await migrate({ 'web/vif0': 'net-bu' }), undefined)
    } finally {
      plugin.unload()
    }
  })

  test('refuses nothing in a pool without VDF, but a quarantined VM moving into it', async () => {
    // no host ever had an agent, nothing published
    const pools = { [POOL]: {}, B: { otherConfig: { 'vdf:policy': POLICY } } }
    const hosts = {
      'h-none': hostIn(POOL, undefined),
      'h-none-2': hostIn(POOL, undefined),
      'b-ok': hostIn('B', status()),
    }
    const inB = vm => ({ ...vm, $pool: 'B', power_state: 'Running' })
    const { xo, check, pool } = setUp({ pools, hosts, vms: [QUARANTINED, WEB] })
    const plugin = await loaded(xo)
    try {
      for (const operation of ['start', 'resume']) {
        for (const host of [xo.hosts['h-none'], undefined]) {
          assert.equal(await check({ operation, vm: QUARANTINED, host }), undefined)
        }
      }
      // within the pool: as unfiltered on either host
      const running = { ...QUARANTINED, power_state: 'Running' }
      assert.equal(await check({ operation: 'migrate', vm: running, host: xo.hosts['h-none-2'] }), undefined)

      // into it from a pool with VDF: quarantined, it would lose its filter
      const into = vm => check({ operation: 'migrate', vm: inB(vm), host: xo.hosts['h-none'], pool: pool(POOL) })
      assert.equal((await into(QUARANTINED)).reason, 'no firewall agent on host "h-none"')
      // protected in B by a group, but no policy applies to it here: stage 1's tag guard decides about its tags
      assert.equal(await into(WEB), undefined)
    } finally {
      plugin.unload()
    }
  })

  test('lists no host of a pool without VDF', async () => {
    const pools = { [POOL]: {}, B: {} }
    const hosts = { 'h-none': hostIn(POOL, undefined), 'b-none': hostIn('B', undefined), 'b-ok': hostIn('B', status()) }
    const vms = [
      { ...QUARANTINED, power_state: 'Running', $container: 'h-none' },
      { ...QUARANTINED, id: 'q-b', name_label: 'q-b', $pool: 'B', power_state: 'Running', $container: 'b-none' },
    ]
    const { xo } = setUp({ pools, hosts, vms })
    const plugin = await loaded(xo)
    try {
      // B: an agent on b-ok, so b-none is listed; the pool without VDF isn't
      assert.deepEqual(
        (await xo.route('get', '/unenforced')).result.pools.map(({ id, hosts }) => [id, hosts.map(host => host.id)]),
        [['B', ['b-none']]]
      )
    } finally {
      plugin.unload()
    }
  })

  test('lets XO administrators and users with the firewall publish privilege on the pool override it', async () => {
    const publisher = { id: 'publisher', permission: 'none' }
    const reader = { id: 'reader', permission: 'none' }
    const { xo, pool } = setUp({
      users: [ADMIN, publisher, reader],
      privileges: [
        ['publisher', POOL, 'publish'],
        ['reader', POOL, 'read'],
      ],
    })
    const plugin = await loaded(xo)
    try {
      const [guard] = xo.placementGuards
      assert.equal(await guard.mayBypass({ user: ADMIN, pool: pool(POOL) }), true)
      assert.equal(await guard.mayBypass({ user: publisher, pool: pool(POOL) }), true)
      assert.equal(await guard.mayBypass({ user: reader, pool: pool(POOL) }), false)
    } finally {
      plugin.unload()
    }
  })

  test('lists, per pool the user may read, the hosts that cannot enforce while protected VMs run there', async () => {
    const reader = { id: 'reader', permission: 'none' }
    const pools = { [POOL]: { otherConfig: { 'vdf:policy': POLICY } }, B: { otherConfig: { 'vdf:policy': POLICY } } }
    const hosts = {
      ...HOSTS,
      'b-none': hostIn('B', undefined),
      // it keeps enforcing its last valid policy: not listed
      'h-rejecting': hostIn(POOL, status({ doc: 'older', rejected: 'unknown tier' })),
    }
    const running = (vm, host) => ({ ...vm, power_state: 'Running', $container: host })
    const vms = [
      running(WEB, 'h-none'),
      running(QUARANTINED, 'h-stale'),
      // paused: exchanges nothing, as XO 6 counts exposed VMs
      { ...running(vmWith('paused', ['vdf:quarantine']), 'h-stale'), power_state: 'Paused' },
      running(PLAIN, 'h-none'),
      running(vmWith('web-2', ['vdf:role=web']), 'h-ok'),
      running(vmWith('web-3', ['vdf:role=web']), 'h-rejecting'),
      { ...running(vmWith('web-b', ['vdf:role=web']), 'b-none'), $pool: 'B' },
      // halted: runs nowhere
      { ...WEB, id: 'web-halted', $container: 'h-none' },
    ]
    const { xo } = setUp({ pools, hosts, vms, users: [ADMIN, reader], privileges: [['reader', POOL, 'read']] })
    const plugin = await loaded(xo)
    try {
      const expected = {
        id: POOL,
        name: `Pool ${POOL}`,
        hosts: [
          {
            id: 'h-none',
            name: 'h-none',
            state: 'missing',
            reason: 'no firewall agent on host "h-none"',
            vms: [{ id: 'web', name: 'web' }],
          },
          {
            id: 'h-stale',
            name: 'h-stale',
            state: 'stale',
            reason: 'the firewall agent on host "h-stale" has not reported since 2026-11-01T00:00:00.000Z',
            since: '2026-11-01T00:00:00.000Z',
            vms: [{ id: 'quarantined', name: 'quarantined' }],
          },
        ],
      }
      assert.deepEqual((await xo.route('get', '/unenforced', { user: reader })).result, { pools: [expected] })
      assert.deepEqual((await xo.route('get', '/unenforced')).result.pools, [
        expected,
        {
          id: 'B',
          name: 'Pool B',
          hosts: [
            {
              id: 'b-none',
              name: 'b-none',
              state: 'missing',
              reason: 'no firewall agent on host "b-none"',
              vms: [{ id: 'web-b', name: 'web-b' }],
            },
          ],
        },
      ])
    } finally {
      plugin.unload()
    }
  })
})

// vdf#96. The XAPI fake above uses the same master publish path for
// restoring as it does for an ordinary publish, including a mixed pool.
describe('pool lifecycle', () => {
  const params = { id: POOL }
  const policy = async (xo, user) => (await xo.route('get', '/pools/{id}/policy', { params, user })).result
  const post = (xo, action, body, user) => xo.route('post', `/pools/{id}/actions/${action}`, { params, body, user })
  const disable = async (xo, expectedDocId, revision = 0) =>
    (await post(xo, 'disable', { expectedDocId, revision })).result
  const restore = async (xo, id, revision = 0) => (await post(xo, 'restore', { id, revision })).result
  const original = text(document(8080))
  const initial = { 'vdf:policy': original }
  const setup = async (t, options) => {
    const xo = fakeXo({ otherConfig: initial, ...options })
    const plugin = await loaded(xo)
    t.after(() => plugin.unload())
    return { xo, plugin }
  }

  test('only XO administrators can disable or restore, even with full firewall rights or a pool ACL', async t => {
    const { xo } = await setup(t, {
      privileges: [['rbac', POOL, '*']],
      acls: [['legacy', POOL, 'administrate']],
    })
    for (const id of ['rbac', 'legacy']) {
      const user = { id, permission: 'none' }
      assert.equal((await policy(xo, user)).canManageLifecycle, false)
      for (const action of ['disable', 'restore']) {
        assert.equal((await post(xo, action, {}, user)).status, 403)
        assert.equal(xo.routes.find(route => route.endpoint.endsWith('/' + action)).scope, undefined)
      }
    }
    assert.equal(xo.calls.length, 0)
    assert.equal((await policy(xo)).canManageLifecycle, true)
    assert.deepEqual(xo.xapi.pool.other_config, initial)
  })

  test('removes all formats in one write and restores local rules with the current global revision after restart', async t => {
    const vm = {
      id: 'guest',
      $pool: POOL,
      power_state: 'Running',
      tags: ['vdf:role=web', QUARANTINE_TAG],
      addresses: { '0/ipv4/0': '10.0.0.1' },
    }
    const { xo, plugin } = await setup(t, {
      pools: { [POOL]: { otherConfig: { ...initial, other: 'kept' } }, B: {} },
      vms: [vm],
    })
    const publish = async (revision, port) =>
      (
        await xo.route('post', '/global/actions/publish', {
          body: { policy: text(document(port)), scope: { all: true }, revision },
        })
      ).result
    assert.equal((await publish(0, 80)).ok, true)
    const active = await policy(xo)
    assert.equal(active.global.inScope, true)
    assert.equal(active.global.owner, undefined)
    const config = xo.xapi.pool.other_config
    Object.assign(config, { 'vdf:policy.v2.base': 'stale', 'vdf:policy.v9': 'stale', 'vdf:policy.forced': 'old' })
    assert.deepEqual(await disable(xo, active.docId, 1), { ok: true })
    assert.equal(xo.calls.filter(call => call.method === 'pool.set_other_config').length, 1)
    assert.deepEqual(Object.keys(xo.xapi.pool.other_config).sort(), ['other', 'vdf:disabled', 'vdf:global.owner'])
    const off = await policy(xo)
    assert.equal(off.canEdit, false)
    assert.equal(off.disabled.canRestore, true)
    assert.equal(off.disabled.disabledBy, ADMIN.email)
    assert.equal(off.disabled.docId, active.docId)
    assert.equal(off.global.inScope, false)
    assert.equal(off.document, null)
    assert.deepEqual((await syncHistoryOf(xo)).at(-1).disable.id, off.disabled.id)
    assert.equal((await post(xo, 'publish_policy', { policy: original, force: true })).result.published, false)
    assert.equal((await post(xo, 'check_policy', { policy: original })).result.ok, false)
    const global = await publish(1, 443)
    assert.equal(global.ok, true)
    assert.equal(global.pools.find(pool => pool.id === POOL).disabled, true)
    await plugin.syncNow()
    const status = (await xo.route('get', '/global')).result
    assert.equal(status.pools.find(pool => pool.id === POOL).inScope, false)
    assert.deepEqual(status.members.web, [])
    assert.deepEqual(xo.vmTags.get(vm.id), vm.tags)
    assert.equal(
      xo.calls.some(call => call.method?.startsWith('VM.')),
      false
    )
    const saved = xo.xapi.pool.other_config
    xo.disconnect(POOL)
    const disconnected = (await xo.route('get', '/global')).result
    assert.deepEqual(disconnected.members.web, [])
    assert.equal(disconnected.pools.find(pool => pool.id === POOL).disabled, true)
    plugin.unload()

    const restart = await setup(t, { store: xo.store, otherConfig: saved, agent: { mixed: true } })
    await restart.plugin.syncNow()
    assert.equal((await policy(restart.xo)).disabled.id, off.disabled.id)
    assert.equal((await restore(restart.xo, off.disabled.id, 1)).conflict, true)
    assert.equal((await restore(restart.xo, 'wrong-id', 2)).conflict, true)
    assert.deepEqual(await restore(restart.xo, off.disabled.id, 2), { ok: true })
    const activeAgain = await policy(restart.xo)
    assert.equal(activeAgain.disabled, null)
    assert.equal(activeAgain.global.inScope, true)
    assert.equal(activeAgain.key, 'vdf:policy.v2')
    assert.deepEqual(
      activeAgain.document.policies.map(p => p.ingress[0].ports[0]),
      [443, 8080]
    )
    assert.equal(restart.xo.xapi.pool.other_config['vdf:policy'], activeAgain.text)
    assert.equal(restart.xo.xapi.pool.other_config.other, 'kept')
    assert.equal((await syncHistoryOf(restart.xo)).at(-1).publishedBy, ADMIN.email)
    assert.equal((await restore(restart.xo, off.disabled.id, 2)).conflict, true)
  })

  test('checks the live document, owner and required global revision; serializes racing requests', async t => {
    const { xo } = await setup(t)
    const expected = docId(original)
    assert.equal((await disable(xo, 'wrong')).conflict, true)
    assert.equal((await post(xo, 'disable', { expectedDocId: expected })).result.conflict, true)
    xo.xapi.pool.other_config['vdf:global.owner'] = '{"id":"other","name":"other XO"}'
    assert.equal((await disable(xo, expected)).conflict, true)
    delete xo.xapi.pool.other_config['vdf:global.owner']
    const call = xo.xapi.call
    let reads = 0
    xo.xapi.call = (method, ...args) => {
      if (method === 'pool.get_other_config' && ++reads === 2) {
        xo.xapi.pool.other_config['vdf:policy'] = text(document(25))
      }
      return call(method, ...args)
    }
    assert.equal((await disable(xo, expected)).conflict, true)
    assert.equal(xo.xapi.pool.other_config['vdf:policy'], text(document(25)))
    assert.equal(
      xo.calls.some(call => call.method === 'pool.set_other_config'),
      false
    )
    const now = (await policy(xo)).docId
    const both = await Promise.all([disable(xo, now), disable(xo, now)])
    assert.equal(both.filter(r => r.ok).length, 1)
    assert.equal(both.filter(r => r.conflict).length, 1)
    const { id } = (await policy(xo)).disabled
    const restores = await Promise.all([restore(xo, id), restore(xo, id)])
    assert.equal(restores.filter(r => r.ok).length, 1)
    assert.equal(restores.filter(r => r.conflict).length, 1)
  })

  test('does not unpublish without a durable snapshot or lose the current policy on an XAPI failure', async t => {
    const { xo } = await setup(t)
    const put = xo.store.put
    xo.store.put = (key, value) =>
      key.startsWith('history:') ? Promise.reject(new Error('store unavailable')) : put(key, value)
    assert.match((await disable(xo, docId(original))).error, /store unavailable/)
    assert.equal(
      xo.calls.some(call => call.method === 'pool.set_other_config'),
      false
    )
    xo.store.put = put
    const call = xo.xapi.call
    xo.xapi.call = (method, ...args) =>
      method === 'pool.set_other_config' ? Promise.reject(new Error('write refused')) : call(method, ...args)
    assert.match((await disable(xo, docId(original))).error, /write refused/)
    assert.deepEqual(xo.xapi.pool.other_config, initial)
    assert.equal((await policy(xo)).disabled, null)
  })

  test('agent refusals keep the exclusion; interrupted cleanup is retryable without another publish', async t => {
    const agent = { lacking: { [POOL]: [{ host: 'older-host' }] } }
    const { xo } = await setup(t, { agent })
    await disable(xo, docId(original))
    const { id } = (await policy(xo)).disabled
    assert.match((await restore(xo, id)).error, /older-host/)
    assert.equal(
      xo.calls.some(call => call.fn === 'publish'),
      false
    )
    delete agent.lacking[POOL]
    agent.refuse = [POOL]
    assert.match((await restore(xo, id)).error, /refused by the agent/)
    assert.equal((await policy(xo)).disabled.id, id)
    agent.refuse = []
    const call = xo.xapi.call
    xo.xapi.call = (method, ...args) =>
      method === 'pool.remove_from_other_config' ? Promise.reject(new Error('cleanup failed')) : call(method, ...args)
    assert.match((await restore(xo, id)).error, /cleanup failed/)
    assert.equal((await policy(xo)).disabled.canRestore, true)
    xo.xapi.call = call
    const writes = xo.calls.filter(call => call.fn === 'publish').length
    assert.deepEqual(await restore(xo, id), { ok: true })
    assert.equal(xo.calls.filter(call => call.fn === 'publish').length, writes)
    assert.equal((await policy(xo)).disabled, null)
  })

  for (const outside of [false, true]) {
    test('immediate restore while the disable event is delayed, external edit: ' + outside, async t => {
      const { xo } = await setup(t)
      const cached = xo.xapi.pool.other_config
      const call = xo.xapi.call
      let live
      xo.xapi.call = (method, ...args) => {
        if (method === 'pool.set_other_config') {
          live = args[1]
          return
        }
        if (method === 'pool.get_other_config' && live) return { ...live }
        return call(method, ...args)
      }
      assert.deepEqual(await disable(xo, docId(original)), { ok: true })
      const { id } = (await policy(xo)).disabled
      assert.equal(xo.xapi.pool.other_config, cached)
      assert.equal((await restore(xo, 'other')).conflict, true)
      setTimeout(() => {
        xo.xapi.pool.other_config = outside ? { ...live, 'vdf:policy': text(document(25)) } : live
        xo.xapi.call = call
      }, 10)
      const result = await restore(xo, id)
      if (outside) {
        assert.equal(result.conflict, true)
        assert.equal(xo.xapi.pool.other_config['vdf:policy'], text(document(25)))
      } else {
        assert.deepEqual(result, { ok: true })
        assert.equal((await policy(xo)).disabled, null)
      }
      assert.equal(xo.calls.filter(call => call.fn === 'publish').length, outside ? 0 : 1)
    })
  }

  test('a delayed event and a lost reply cannot let sync republish into a disabled pool', async t => {
    const { xo, plugin } = await setup(t)
    await xo.route('post', '/global/actions/publish', {
      body: { policy: text(document()), scope: { all: true }, revision: 0 },
    })
    const cached = xo.xapi.pool.other_config
    let live
    const call = xo.xapi.call
    xo.xapi.call = (method, ...args) => {
      if (method === 'pool.set_other_config') {
        live = args[1]
        throw new Error('reply lost')
      }
      return method === 'pool.get_other_config' && live ? { ...live } : call(method, ...args)
    }
    const expected = (await policy(xo)).docId
    assert.deepEqual(await disable(xo, expected, 1), { ok: true })
    assert.equal(xo.xapi.pool.other_config, cached)
    assert.equal((await policy(xo)).document, null)
    const writes = xo.calls.filter(call => call.fn === 'publish').length
    await plugin.syncNow()
    assert.equal((await post(xo, 'publish_policy', { policy: original })).result.published, false)
    assert.equal(xo.calls.filter(call => call.fn === 'publish').length, writes)
    xo.xapi.pool.other_config = live
    xo.xapi.call = call
    const { id } = (await policy(xo)).disabled
    assert.deepEqual(await restore(xo, id, 1), { ok: true })
  })

  test('a write outside XO during agent validation wins, and an active snapshot survives history rotation', async t => {
    const { xo, plugin } = await setup(t)
    await disable(xo, docId(original))
    const { id } = (await policy(xo)).disabled
    const call = xo.xapi.call
    const config = xo.xapi.pool.other_config
    xo.xapi.call = (method, ...args) => {
      if (method === 'host.call_plugin' && args[2] === 'check') {
        config['vdf:policy'] = text(document(25))
      }
      return call(method, ...args)
    }
    assert.equal((await restore(xo, id)).conflict, true)
    assert.equal(config['vdf:policy'], text(document(25)))
    assert.equal(
      xo.calls.some(call => call.fn === 'publish'),
      false
    )
    xo.xapi.call = call
    const entries = await xo.store.get('history:' + POOL)
    for (let i = 2; i <= 50; i++) {
      entries.push({ ...entries[0], disable: undefined, id: i })
    }
    await xo.store.put('history:' + POOL, entries)
    await plugin.syncNow()
    assert.equal((await syncHistoryOf(xo))[0].disable.id, id)
    delete config['vdf:policy']
    assert.deepEqual(await restore(xo, id), { ok: true })
  })

  test('the latest explicit scope wins on restore and the previous owner is removed', async t => {
    const { xo } = await setup(t)
    const publish = (revision, pools) =>
      xo.route('post', '/global/actions/publish', {
        body: { policy: text(document()), revision, scope: { pools } },
      })
    await publish(0, [POOL])
    const active = await policy(xo)
    assert.equal(active.global.inScope, true)
    await disable(xo, active.docId, 1)
    const { id } = (await policy(xo)).disabled
    await publish(1, [])
    assert.deepEqual(await restore(xo, id, 2), { ok: true })
    const after = await policy(xo)
    assert.equal(after.global.inScope, false)
    assert.deepEqual(after.document, document(8080))
    assert.equal(xo.xapi.pool.other_config['vdf:global.owner'], undefined)
  })

  test('a failed write whose verification also failed can be retried after a fresh read', async t => {
    const { xo } = await setup(t)
    const call = xo.xapi.call
    let offline = false
    xo.xapi.call = (method, ...args) => {
      if (method === 'pool.set_other_config' || offline) {
        offline = true
        throw new Error('unavailable')
      }
      return call(method, ...args)
    }
    assert.match((await disable(xo, docId(original))).error, /unavailable/)
    offline = false
    xo.xapi.call = call
    assert.equal((await policy(xo)).disabled, null)
    assert.deepEqual(await disable(xo, docId(original)), { ok: true })
  })

  test('a foreign publish, an owner change or lost history never leads to a blind restore', async t => {
    const { xo } = await setup(t)
    await disable(xo, docId(original))
    const { id } = (await policy(xo)).disabled
    const config = xo.xapi.pool.other_config
    config['vdf:global.owner'] = '{"id":"foreign"}'
    assert.equal((await restore(xo, id)).conflict, true)
    delete config['vdf:global.owner']
    config['vdf:policy.v10'] = 'another document'
    assert.equal((await restore(xo, id)).conflict, true)
    assert.equal((await policy(xo)).disabled.canRestore, false)
    assert.equal(config['vdf:policy.v10'], 'another document')
    delete config['vdf:policy.v10']
    await xo.store.del('history:' + POOL)
    assert.equal((await restore(xo, id)).conflict, true)
    assert.match((await policy(xo)).disabled.error, /missing/)
    assert.equal(
      xo.calls.some(call => call.fn === 'publish'),
      false
    )
  })
})

test('a receipt must name the exact selected policy bytes', () => {
  const id = 'a'.repeat(32)
  const config = { 'vdf:publication': id + '.' + createHash('sha256').update('{}').digest('hex') }
  assert.equal(publicationId(config, '{}'), id)
  assert.equal(publicationId(config, '{} '), undefined)
  assert.equal(publicationId({}, '{}'), undefined)
  assert.equal(publicationId({ 'vdf:publication': config['vdf:publication'].toUpperCase() }, '{}'), undefined)
})

test('simulation is opt-in and rejects a stale or offline host result without publishing', async () => {
  const xo = fakeXo()
  const plugin = await loaded(xo)
  try {
    const xapi = xo.xapis[POOL]
    xapi.objects.all = Object.fromEntries(
      ['ok', 'old', 'offline'].map(uuid => [uuid, { $type: 'host', uuid, $ref: uuid, enabled: uuid !== 'offline' }])
    )
    const calls = []
    const orig = xapi.call
    xapi.call = async (method, host, plugin, fn, args) => {
      if (method !== 'host.call_plugin') return orig(method, host, plugin, fn, args)
      calls.push(fn)
      if (fn === 'check') return JSON.stringify({ ok: true, document: docId(args.policy) })
      return JSON.stringify({ base: host === 'ok' ? '' : 'stale', candidate: docId(args.policy), checked: 1 })
    }
    const check = async simulate =>
      (
        await xo.route('post', '/pools/{id}/actions/check_policy', {
          params: { id: POOL },
          body: { policy: text(document()), simulate },
        })
      ).result
    assert.equal((await check(false)).hosts, undefined)
    const { hosts } = await check(true)
    assert.equal(hosts[0].checked, 1)
    assert.ok(hosts[1].error)
    assert.ok(hosts[2].error)
    assert.deepEqual(calls, ['check', 'check', 'simulate', 'simulate'])
  } finally {
    plugin.unload()
  }
})

test('XO audit records outcomes without policy content and cannot break a publication', async () => {
  const xo = fakeXo()
  const plugin = await loaded(xo)
  try {
    const audit = []
    xo.on('xo:audit', (event, record) => audit.push({ event, ...record }))
    const publish = expectedDocId =>
      xo.route('post', '/pools/{id}/actions/publish_policy', {
        params: { id: POOL },
        body: { policy: text(document()), expectedDocId },
      })
    await publish('stale')
    await publish('')
    assert.deepEqual(
      audit.map(r => [r.event, r.userId, r.poolId, r.action, r.outcome]),
      [
        ['vdfAction', 'admin', POOL, 'publish', 'conflict'],
        ['vdfAction', 'admin', POOL, 'publish', 'success'],
      ]
    )
    assert.match(audit[1].docId, /^[a-f0-9]{12}$/)
    assert.doesNotMatch(JSON.stringify(audit), /appliedTo|vdf:role|ingress/)
    xo.on('xo:audit', () => {
      throw new Error('audit offline')
    })
    assert.equal((await publish(audit[1].docId)).result.published, true)
  } finally {
    plugin.unload()
  }
})

test('a publisher without read rights cannot sample live network data', async () => {
  const user = { id: 'u', permission: 'none' }
  const xo = fakeXo({ privileges: [[user.id, POOL, 'publish']] })
  const plugin = await loaded(xo)
  try {
    const result = await xo.route('post', '/pools/{id}/actions/check_policy', {
      user,
      params: { id: POOL },
      body: { policy: text(document()), simulate: true },
    })
    assert.equal(result.status, 403)
    assert.equal(
      xo.calls.some(r => r.fn === 'simulate'),
      false
    )
  } finally {
    plugin.unload()
  }
})
test('only one alert while stale, then a recovery', async () => {
  const policy = text(document())
  const xo = fakeXo({
    pools: { [POOL]: { otherConfig: { 'vdf:policy': policy } } },
    hosts: { h: { $pool: POOL, otherConfig: { 'vdf:status': JSON.stringify({ heartbeat: '2001-01-01T00:00:00Z' }) } } },
  })
  const plugin = await loaded(xo)
  const alerts = []
  xo.on('xo:audit', (name, data) => {
    if (name === 'vdfHealth') alerts.push(data.state)
  })
  try {
    plugin.reportHealth()
    plugin.reportHealth()
    xo.hosts.h.otherConfig['vdf:status'] = JSON.stringify({
      heartbeat: new Date().toISOString(),
      doc: docId(policy),
      published: docId(policy),
    })
    plugin.reportHealth()
    assert.deepEqual(alerts, ['stale', 'up-to-date'])
  } finally {
    plugin.unload()
  }
})
describe('shared VLAN host checks', () => {
  const endpoint = '/pools/{id}/networks/{network}/data_admission'
  const params = { id: POOL, network: 'net' }
  async function setup(t) {
    const xo = fakeXo({ networks: { net: { $pool: POOL, _xapiRef: 'OpaqueRef:network' } } })
    const plugin = await loaded(xo)
    t.after(() => plugin.unload())
    const status = {
      network: 'net',
      digest: 'a'.repeat(64),
      vlan: 743,
      guests: 2,
      shared: true,
      busy: false,
      enrolled: false,
      matches: false,
      link: false,
      staged: false,
      loaded: false,
      helper: false,
    }
    const calls = []
    const hosts = { 'OpaqueRef:1': { enabled: true, uuid: 'a' }, 'OpaqueRef:2': { enabled: true, uuid: 'b' } }
    const fixture = {
      hosts,
      status,
      calls,
      check: user => xo.route('get', endpoint, { params, user }),
      apply: (body, user) => xo.route('post', endpoint, { params, body, user }),
    }
    xo.xapi.call = async (method, ref, plugin, fn, args) => {
      calls.push([method, ref, fn, args])
      if (method === 'network.get_record') return { uuid: 'net' }
      if (method === 'host.get_all_records') return hosts
      assert.equal(method, 'host.call_plugin')
      assert.equal(plugin, 'vdf')
      if (fn === 'data_check') return JSON.stringify(status)
      assert.equal(fn, 'data_prepare')
      return '{}'
    }
    return fixture
  }
  test('only an administrator can inspect or stage', async t => {
    const f = await setup(t)
    const user = { id: 'u', permission: 'none' }
    assert.equal((await f.check(user)).status, 403)
    assert.equal((await f.apply({}, user)).status, 403)
    assert.equal(f.calls.length, 0)
  })
  test('rechecks inventory, only forwards a bounded operation and refuses a busy host', async t => {
    const f = await setup(t)
    const { result } = await f.check()
    assert.equal(result.canStage, true)
    const body = {
      operation: 'stage-shared',
      digest: f.status.digest,
      members: JSON.stringify(result.hosts.map(h => [h.id, h.state])),
    }
    assert.equal((await f.apply({ ...body, operation: 'restart' })).status, 409)
    assert.equal((await f.apply({ ...body, digest: 'b'.repeat(64) })).status, 409)
    f.status.busy = true
    assert.equal((await f.apply(body)).status, 409)
    f.status.busy = false
    assert.equal((await f.apply(body)).status, 200)
    assert.deepEqual(
      f.calls.filter(c => c[2] === 'data_prepare').map(c => c[3]),
      [1, 2].map(() => ({ network: 'net', digest: body.digest, operation: body.operation }))
    )
    f.hosts['OpaqueRef:2'].enabled = false
    const report = (await f.check()).result
    assert.equal(report.consistent, false)
    assert.equal(report.canStage, false)
    assert.equal(report.hosts[1].state, 'unavailable')
  })
  test('shows withdrawal steps and rejects incomplete host results', async t => {
    const f = await setup(t)
    Object.assign(f.status, { enrolled: true, matches: true, link: true, helper: true })
    assert.equal((await f.check()).result.hosts[0].state, 'retiring')
    f.status.helper = false
    assert.equal((await f.check()).result.hosts[0].state, 'cleanup')
    delete f.status.link
    assert.equal((await f.check()).result.hosts[0].state, 'unavailable')
  })
})

test('info filters VDF incidents by pool and keeps one identity until the host recovers', async t => {
  const who = { id: 'ops', permission: 'none' }
  const policy = { 'vdf:policy': text(document()) }
  const xo = fakeXo({
    pools: {
      A: { otherConfig: policy },
      B: { otherConfig: policy },
      C: {},
      D: { otherConfig: { 'vdf:disabled': '{}' } },
    },
    hosts: {
      first: { $pool: 'A' },
      other: { $pool: 'B', otherConfig: { 'vdf:status': JSON.stringify({ heartbeat: '2000-01-01T00:00:00Z' }) } },
      halted: { $pool: 'A', power_state: 'Halted' },
      inactive: { $pool: 'C' },
      disabled: { $pool: 'D', otherConfig: { 'vdf:status': '{}' } },
    },
    privileges: [[who.id, 'A', 'read']],
  })
  const plugin = await loaded(xo)
  t.after(() => plugin.unload())
  const info = async user => (await xo.route('get', '/info', { user })).result.agentAlerts ?? []
  const alerts = await info(who)
  assert.equal(alerts.length, 1)
  const [incident] = alerts
  assert.ok(incident.id)
  assert.deepEqual(incident, { id: incident.id, host: 'first', poolId: 'A', state: 'missing' })
  assert.deepEqual(await info({ id: 'outsider', permission: 'none' }), [])
  assert.deepEqual((await info(ADMIN)).map(a => a.state).sort(), ['missing', 'stale'])
  plugin.reportHealth()
  assert.deepEqual(await info(who), alerts)
  xo.hosts.first.otherConfig['vdf:status'] = JSON.stringify({ heartbeat: new Date().toISOString() })
  plugin.reportHealth()
  assert.deepEqual(await info(who), [])
  delete xo.hosts.first.otherConfig['vdf:status']
  plugin.reportHealth()
  assert.notEqual((await info(who))[0].id, incident.id)
})
