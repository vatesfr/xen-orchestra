import { createHash, randomUUID } from 'node:crypto'
import { isIP } from 'node:net'
import { hostname } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import { isDeepStrictEqual } from 'node:util'
import { hasPrivilegeOn } from '@xen-orchestra/acl'
import { createLogger } from '@xen-orchestra/log'

import { draftSnapshot } from './draft.mjs'
import {
  addressOverlaps,
  canonical,
  checkGlobalDocument,
  checkLocalDocument,
  compose,
  duplicateAddresses,
  emptyDocument,
  globalMembers,
  globalPart,
  hasGlobalPart,
  hostEnforcement,
  hostStatus,
  inScope,
  isFresh,
  isStopping,
  isVdfLocked,
  managesVdf,
  sameAddresses,
  keepGlobalPart,
  localPart,
  memberConflicts,
  OWNER_KEY,
  poolOwner,
  poolSyncState,
  prepareRemoteIps,
  reservedTierPolicies,
  runningVmRecords,
  serialize,
  staticPeerRisks,
  supportsVdfLock,
  UNPROTECTED_TAG,
  VDF_LOCKING_KEY,
  vdfLockEnforcement,
  vmProtections,
} from './global.mjs'
import {
  appendEntry,
  isQuarantineLift,
  liftedQuarantines,
  listEntries,
  nextEntryId,
  notInheritedEntry,
  resolveLifts,
  summarize,
  tagChangeEntry,
} from './history.mjs'
import {
  assertUnchanged,
  conflict,
  DISABLED_KEY,
  disabledStatus,
  hasPolicyKeys,
  markerId,
  readConfig,
  unpublish,
} from './lifecycle.mjs'
import { simulationProbe, trace } from './trace.mjs'

const log = createLogger('xo:xo-server-vdf')

// The policy lives in pool.other_config, one key per format (vdf-agent
// publish writes them): agents enforce the newest key they can read whose
// base still matches the older keys (agent/inventory.go: candidates).
const KEY_V1 = 'vdf:policy'
const KEY_V2 = 'vdf:policy.v2'
const KEY_V2_BASE = 'vdf:policy.v2.base'
const KEY_V3 = 'vdf:policy.v3'
const KEY_V3_BASE = 'vdf:policy.v3.base'
// documents with a policy in monitor mode (vdf#13): agents before it never
// see them, and keep the v3 document
const KEY_V4 = 'vdf:policy.v4'
const KEY_V4_BASE = 'vdf:policy.v4.base'
// documents with port ranges (vdf#54): agents before them get the ranges
// listed port by port in the older keys, or keep their last document
const KEY_V5 = 'vdf:policy.v5'
const KEY_V5_BASE = 'vdf:policy.v5.base'
// documents with egress rules (vdf#53): agents before them get the
// document without its egress rules in the older keys
const KEY_V6 = 'vdf:policy.v6'
const KEY_V6_BASE = 'vdf:policy.v6.base'
// documents with per-network groups (vdf#36): only there, agents before
// them keep their last document
const KEY_V7 = 'vdf:policy.v7'
const KEY_V7_BASE = 'vdf:policy.v7.base'
// documents with a group on networks alone (vdf#98): only there, agents
// before them keep their last document
const KEY_V8 = 'vdf:policy.v8'
const KEY_V8_BASE = 'vdf:policy.v8.base'
// documents with declared infrastructure services (vdf#103): only there,
// agents before them keep their last document (unless a publish is forced)
const KEY_V9 = 'vdf:policy.v9'
const KEY_V9_BASE = 'vdf:policy.v9.base'

const PLUGIN = 'vdf'

const sha256Hex = (text, bytes) =>
  createHash('sha256')
    .update(text)
    .digest('hex')
    .slice(0, bytes * 2)

const v2Base = v1 => sha256Hex(v1, 8)
const v3Base = (v1, v2) => v2Base(v1 + '\x00' + v2)
const v4Base = (v1, v2, v3) => v2Base(v1 + '\x00' + v2 + '\x00' + v3)
const v5Base = (v1, v2, v3, v4) => v2Base(v1 + '\x00' + v2 + '\x00' + v3 + '\x00' + v4)
const v6Base = (v1, v2, v3, v4, v5) => v2Base(v1 + '\x00' + v2 + '\x00' + v3 + '\x00' + v4 + '\x00' + v5)
const v7Base = (v1, v2, v3, v4, v5, v6) =>
  v2Base(v1 + '\x00' + v2 + '\x00' + v3 + '\x00' + v4 + '\x00' + v5 + '\x00' + v6)
const v8Base = (v1, v2, v3, v4, v5, v6, v7) =>
  v2Base(v1 + '\x00' + v2 + '\x00' + v3 + '\x00' + v4 + '\x00' + v5 + '\x00' + v6 + '\x00' + v7)
const v9Base = (v1, v2, v3, v4, v5, v6, v7, v8) =>
  v2Base(v1 + '\x00' + v2 + '\x00' + v3 + '\x00' + v4 + '\x00' + v5 + '\x00' + v6 + '\x00' + v7 + '\x00' + v8)

// short id of a document, as agents report it in host other_config vdf:status
export const docId = text => (text ? sha256Hex(text, 6) : '')

// Same receipt as agent/publication.go. Validate against the selected
// bytes, including after a downgrade or an out-of-band publication.
export function publicationId(config, text) {
  const value = config?.['vdf:publication']
  if (
    text &&
    typeof value === 'string' &&
    value.length === 97 &&
    /^[a-f0-9]{32}\./.test(value) &&
    value.slice(33) === sha256Hex(text, 32)
  )
    return value.slice(0, 32)
}

export function publishedPolicy(otherConfig, previous) {
  const v1 = otherConfig[KEY_V1] ?? ''
  const v2 = otherConfig[KEY_V2] ?? ''
  const v3 = otherConfig[KEY_V3] ?? ''
  const v4 = otherConfig[KEY_V4] ?? ''
  const v5 = otherConfig[KEY_V5] ?? ''
  const v6 = otherConfig[KEY_V6] ?? ''
  const v7 = otherConfig[KEY_V7] ?? ''
  const v8 = otherConfig[KEY_V8] ?? ''
  const v9 = otherConfig[KEY_V9] ?? ''

  let key
  let text
  if (v9 !== '' && otherConfig[KEY_V9_BASE] === v9Base(v1, v2, v3, v4, v5, v6, v7, v8)) {
    ;[key, text] = [KEY_V9, v9]
  } else if (v8 !== '' && otherConfig[KEY_V8_BASE] === v8Base(v1, v2, v3, v4, v5, v6, v7)) {
    ;[key, text] = [KEY_V8, v8]
  } else if (v7 !== '' && otherConfig[KEY_V7_BASE] === v7Base(v1, v2, v3, v4, v5, v6)) {
    ;[key, text] = [KEY_V7, v7]
  } else if (v6 !== '' && otherConfig[KEY_V6_BASE] === v6Base(v1, v2, v3, v4, v5)) {
    ;[key, text] = [KEY_V6, v6]
  } else if (v5 !== '' && otherConfig[KEY_V5_BASE] === v5Base(v1, v2, v3, v4)) {
    ;[key, text] = [KEY_V5, v5]
  } else if (v4 !== '' && otherConfig[KEY_V4_BASE] === v4Base(v1, v2, v3)) {
    ;[key, text] = [KEY_V4, v4]
  } else if (v3 !== '' && otherConfig[KEY_V3_BASE] === v3Base(v1, v2)) {
    ;[key, text] = [KEY_V3, v3]
  } else if (v2 !== '' && otherConfig[KEY_V2_BASE] === v2Base(v1)) {
    ;[key, text] = [KEY_V2, v2]
  } else if (v1 !== '') {
    ;[key, text] = [KEY_V1, v1]
  }
  if (key === undefined) {
    return { key: null, docId: '', text: null, document: null }
  }

  // The key or text may have changed while awaiting the outside change
  // tracker. Reuse a parsed document only on an exact match.
  if (previous?.key === key && previous.text === text) {
    return previous
  }
  let document = null
  let parseError
  try {
    document = JSON.parse(text)
  } catch (error) {
    parseError = error.message
  }
  return { key, docId: docId(text), text, document, parseError }
}

const PARAMS_ID = { id: { type: 'string', example: '355ee47d-ff4c-4924-3db2-fd86ae629676' } }

const BODY_POLICY = { policy: { type: 'string', description: 'the policy document (JSON text)' } }

const BODY_PUBLISH = {
  ...BODY_POLICY,
  force: {
    type: 'boolean',
    optional: true,
    description:
      "publish even if some hosts' agent lacks what the document needs (the check's lacking: they enforce what they can of it, or keep their last policy); the agent records it in the pool (vdf:policy.forced)",
  },
  expectedDocId: {
    type: 'string',
    optional: true,
    description:
      "id of the document the edit started from ('' for none): refused if the pool's document changed meanwhile",
  },
}

const PARAMS_ENTRY = {
  ...PARAMS_ID,
  entry: { type: 'string', example: '12' },
}

const PARAMS_GLOBAL_ENTRY = { entry: { type: 'string', example: '4' } }

const QUARANTINE_TAG = 'vdf:quarantine'

const BODY_QUARANTINE = {
  vm: { type: 'string', description: 'the VM id' },
  quarantined: { type: 'boolean', description: 'whether the VM should carry the quarantine tag' },
}

const BODY_ACKNOWLEDGE = {
  entry: { type: 'number', example: 3, description: 'the id of the entry, in the pool history tagChanges' },
}

const GLOBAL_SCOPE = 'global'

const historyKey = scopeId => `history:${scopeId}`

// vdf: tags changed outside XO, and not inherited by a new VM, per pool
// (history.mjs: tagChangeEntry, notInheritedEntry)
const tagChangesKey = poolId => `tag-changes:${poolId}`

// emitted by xo-server's reserved-tags mixin for each vdf: tag change XAPI
// reports on a VM or network
const RESERVED_TAG_CHANGE_EVENT = 'xo:reservedTagChanged'

// emitted by xo-server's reserved-tags mixin when it strips the vdf: tags a
// new VM's creator may not add
const RESERVED_TAGS_STRIPPED_EVENT = 'xo:reservedTagsStripped'

// what this XO last saw of a pool, and what it wrote there (vdf#32)
const seenKey = poolId => `seen:${poolId}`

// an owner as compared: its id and since (null: none)
const ownerKey = owner => (owner == null ? null : `${owner.id}\x00${owner.since ?? ''}`)

// this XO's writes a pool's events may still bring: the latest ones
const EXPECT_LENGTH = 8

const BODY_TRACE = {
  from: { type: 'string', example: '6c51b800-7de2-3b18-23b3-26d89b749a46' },
  to: { type: 'string', example: '192.168.1.76' },
  proto: { type: 'enum', enum: ['tcp', 'udp', 'icmp', 'any'] },
  port: { type: 'number', optional: true, example: 5432 },
  state: { type: 'enum', enum: ['new', 'established', 'revoked'], optional: true },
  family: { type: 'number', optional: true },
  broadcast: { type: 'boolean', optional: true },
}

// The addresses of a VDF lock (vdf#41), per family: single addresses only
// (XAPI takes prefixes, which would let the guest pick any address in
// one), no IPv6 link-local (always allowed) nor IPv4-mapped, canonical as
// agents compare them. { ipv4, ipv6 }, or { error }.
export function lockAddresses({ ipv4, ipv6 } = {}) {
  const lists = { ipv4, ipv6 }
  const result = { ipv4: [], ipv6: [] }
  for (const [family, list] of Object.entries(lists)) {
    const version = family === 'ipv4' ? 4 : 6
    if (!Array.isArray(list)) {
      return { error: `${family}: a list of addresses` }
    }
    for (const entry of list) {
      if (typeof entry !== 'string' || entry.includes('%') || isIP(entry.trim()) !== version) {
        return { error: `${family}: ${JSON.stringify(entry)} isn't an IPv${version} address (a prefix neither)` }
      }
      const address = version === 4 ? entry.trim() : new URL(`http://[${entry.trim()}]`).hostname.slice(1, -1)
      if (version === 4 && (address === '0.0.0.0' || /^127\./.test(address) || Number(address.split('.')[0]) >= 224)) {
        // unspecified, loopback, multicast (224/4) or reserved and broadcast
        return { error: `ipv4: ${entry} can't be an interface's address` }
      }
      // unspecified, loopback (::1) and IPv4-compatible (::a.b.c.d, the
      // first 96 bits zero), multicast (ff00::/8), IPv4-mapped
      // (::ffff:0:0/96). A link-local address (fe80::/10) is one: the agent
      // lets ND from link-local through from the VIF's own EUI-64 one only,
      // so a guest using another (random, stable-privacy) needs it listed;
      // it never counts as a member address.
      if (
        version === 6 &&
        (/^::(([0-9a-f]{1,4}:)?[0-9a-f]{1,4})?$/.test(address) ||
          /^ff[0-9a-f]{2}:/.test(address) ||
          address.startsWith('::ffff:'))
      ) {
        return {
          error: `ipv6: ${entry} can't be an interface's address (loopback, multicast, IPv4-mapped or compatible)`,
        }
      }
      if (!result[family].includes(address)) {
        result[family].push(address)
      }
    }
  }
  if (result.ipv4.length + result.ipv6.length === 0) {
    // locked to nothing, the interface would be cut off
    return { error: 'an interface locked to no address would be cut off: give its addresses' }
  }
  return result
}

const EXPECTED_NETWORK = {
  type: 'string',
  optional: true,
  description: 'Network seen when the user confirmed the operation',
}

const BODY_VDF_LOCK = {
  expectedNetworkId: EXPECTED_NETWORK,
  ipv4: { type: 'array', items: { type: 'string' }, example: ['192.168.1.10'] },
  ipv6: { type: 'array', items: { type: 'string' }, example: ['2001:db8::10'] },
}

const BODY_VDF_UNLOCK = {
  expectedNetworkId: EXPECTED_NETWORK,
  clear: { type: 'boolean', optional: true, description: 'also empty its allowed addresses' },
}

const BODY_GLOBAL = {
  policy: { type: 'string', description: 'the global document (JSON text): groups and policies, names without prefix' },
  scope: {
    type: 'object',
    fields: {
      all: { type: 'boolean', optional: true },
      pools: { type: 'array', items: { type: 'string' }, optional: true },
    },
  },
  revision: {
    type: 'number',
    optional: true,
    description:
      'revision the edit started from, 0 for the first publish: a publish from an older one is refused with conflict: true (required to publish, ignored by check)',
  },
  forcePools: {
    type: 'array',
    items: { type: 'string' },
    optional: true,
    description:
      "pools to publish to even if some hosts' agent lacks what their document needs (lacking): without it such a pool refuses, and so does the publish",
  },
}

// pools whose sync failed are retried at most this often
const SYNC_RETRY_MS = 60e3

// a pool a global publish couldn't write is retried sooner: the user just
// published, and waits for every pool to enforce it
const PUBLISH_RETRY_MS = 5e3

// the running VMs of a connected pool are saved at least this often, so
// that their age is known if XO loses the pool
const VM_CACHE_SAVE_MS = 60e3

const QUERY_LOG = {
  lines: { type: 'number', optional: true, example: 200 },
  since: { type: 'string', optional: true, example: '2026-10-22T08:00:00.000Z' },
}

const QUERY_MONITOR = {
  policy: { type: 'string', optional: true, example: 'db' },
  since: { type: 'string', optional: true, example: '2026-10-22T08:00:00Z' },
  lines: { type: 'number', optional: true, example: 500 },
}

// Monitor mode (vdf#13): each host reports what its monitored policies
// would drop for the VMs it runs. A VM that moved shows on several hosts:
// one entry per (source, VM and its interface, egress destination, proto,
// port, policy, rule, alone and shadowed tier), counts added, first and
// last seen over all hosts, most recently seen first. An "alone" entry
// (vdf#86) is what the policy would drop once the enforced policies it
// names (shadowedBy, the newest entry's), of tier shadowedTier (its own,
// or an earlier one), no longer apply to the VM: kept apart from the same
// flow's entry of what enforcing breaks now, and from another shadowed
// tier's.
export function mergeMonitor(hosts) {
  const byKey = new Map()
  for (const { host, entries = [] } of hosts) {
    for (const entry of entries) {
      const key = [
        entry.src,
        entry.vm,
        entry.vif ?? '',
        entry.egress === true ? `>${entry.dst ?? ''}` : '',
        entry.proto,
        entry.port ?? 0,
        entry.policy,
        entry.rule ?? 0,
        // one isolated pass per shadowed tier: its own entries
        entry.alone === true ? `alone:${entry.shadowedTier ?? ''}` : '',
      ].join('|')
      const merged = byKey.get(key)
      if (merged === undefined) {
        byKey.set(key, { ...entry, hosts: [host], expired: entry.expired === true })
        continue
      }
      merged.count += entry.count
      merged.first = entry.first < merged.first ? entry.first : merged.first
      if (entry.last > merged.last) {
        merged.last = entry.last
        merged.vmName = entry.vmName
        if (entry.shadowedBy !== undefined) {
          merged.shadowedBy = entry.shadowedBy
        }
      }
      merged.hosts.push(host)
      // still monitored somewhere: not expired
      merged.expired = merged.expired && entry.expired === true
    }
  }
  return [...byKey.values()].sort((a, b) => (a.last > b.last ? -1 : a.last < b.last ? 1 : 0))
}

// The shadowed tiers each host's agent left without an isolated pass
// (vdf#86, past its cap of tier visits): what their monitored policies
// alone would drop isn't checked there. One per policy, VIF, direction and
// tier, whatever the hosts (a VM that moved); absent from older agents.
export function mergeUnchecked(hosts) {
  const byKey = new Map()
  for (const { unchecked = [] } of hosts) {
    for (const item of Array.isArray(unchecked) ? unchecked : []) {
      const key = [item.policy, item.vif, item.egress === true ? 'out' : 'in', item.tier].join('|')
      if (!byKey.has(key)) {
        byKey.set(key, item)
      }
    }
  }
  return [...byKey.values()]
}

const userLabel = user => user?.email ?? user?.name ?? user?.id

const isAdmin = user => user?.permission === 'admin'

// the actions of the RBAC `firewall` resource, whose object is the pool
const FIREWALL_ACTIONS = ['read', 'publish', 'membership', 'quarantine:add', 'quarantine:remove']

// the legacy ACL on the pool that counts as each firewall action, for messages
const legacyPermissionFor = action => (action === 'read' ? 'view' : 'administrate')

// Build an index for this request, preserving XO's order within each bucket.
function groupBy(objects, key) {
  const groups = new Map()
  for (const object of objects) {
    const id = object[key]
    if (!groups.has(id)) {
      groups.set(id, [])
    }
    groups.get(id).push(object)
  }
  return groups
}

function forbidden(res, message) {
  res.status(403)
  return { error: message }
}

// XO's config export only covers registered config managers, which can't
// be unregistered: the plugin registers once per process, and the
// exporter and importer work on the store whether the plugin is loaded or
// not (a loaded plugin reloads what was imported).
let configManagerRegistered = false
let loadedPlugin

async function readStore(store) {
  const data = { history: {} }
  for await (const { key, value } of store.createReadStream()) {
    if (key.startsWith('history:')) {
      data.history[key.slice('history:'.length)] = value
    } else {
      data[key] = value
    }
  }
  return data
}

async function writeStore(store, { history = {}, ...rest }) {
  const keys = []
  for await (const key of store.createKeyStream()) {
    keys.push(key)
  }
  await Promise.all(keys.map(key => store.del(key)))
  for (const [key, value] of Object.entries(rest)) {
    if (value !== undefined && value !== null) {
      await store.put(key, value)
    }
  }
  for (const [scopeId, entries] of Object.entries(history)) {
    if (Array.isArray(entries)) {
      await store.put(historyKey(scopeId), entries)
    }
  }
}

// An import keeps this XO's identity (vdf#20): an export restored on a
// second XO (upgrade test, staging copy, DR rehearsal) while the first one
// still runs must not make both the owner of the same pools. The imported
// identity is recorded as the XO this one replaces, and its pools stay
// its own until an administrator takes them over (take_over_replaced).
// Importing an export of this same XO changes nothing.
//
// What this XO saw in its pools (seen:<pool id>, vdf#32) stays its own too:
// an export's, older, would make every change since then look like one made
// outside this XO.
export async function importStore(store, { instance: imported, replaces, ...data }) {
  const own = (await store.has('instance')) ? await store.get('instance') : newInstance()
  const isOther = typeof imported?.id === 'string' && imported.id !== own.id
  const seen = {}
  for await (const { key, value } of store.createReadStream()) {
    if (key.startsWith('seen:')) {
      seen[key] = value
    }
  }
  await writeStore(store, {
    ...Object.fromEntries(Object.entries(data).filter(([key]) => !key.startsWith('seen:'))),
    ...seen,
    instance: own,
    replaces: isOther ? { id: imported.id, name: imported.name, importedAt: new Date().toISOString() } : replaces,
  })
}

const newInstance = () => ({ id: randomUUID(), name: hostname() })

function registerConfigManager(xo) {
  if (configManagerRegistered || typeof xo.addConfigManager !== 'function') {
    return
  }
  configManagerRegistered = true
  xo.addConfigManager(
    'vdf',
    async () => readStore(await xo.getStore('vdf')),
    async data => {
      await importStore(await xo.getStore('vdf'), data)
      await loadedPlugin?.reloadStore()
    }
  )
}

// Tech preview (vdf#42): opt-in. xo-server loads a plugin without a
// configuration schema as soon as it's installed; with a required setting,
// it stays unloaded until an administrator enables it in Settings > Plugins.
// Unloading it is the kill switch: its routes go away, so does the
// firewall interface (XO 6 shows it only while GET /plugins/vdf/info
// answers), and nothing runs in the background.
export const configurationSchema = {
  type: 'object',
  properties: {
    enableTechPreview: {
      type: 'boolean',
      title: 'Enable the VDF firewall (tech preview)',
      description:
        "Shows the Firewall pages in XO 6 and lets administrators publish policies to pools whose hosts run the vdf agent. Unload the plugin to hide them again: policies already published stay enforced by the hosts' agents.",
      enum: [true],
    },
  },
  required: ['enableTechPreview'],
}

// who may start or move a protected VM onto a host that can't enforce
// (bypassFirewallCheck): who may change what the firewall enforces there
const BYPASS_RIGHT = 'XO administrators and users with the firewall publish privilege on the pool'

class VdfPlugin {
  #unregisterRoutes
  #unregisterPlacementGuard
  #xo

  // XO-wide configuration (global.mjs): { document, revision, scope,
  // publishedAt, publishedBy }, persisted in XO's store
  #store
  #global

  // per pool: last write { at, ok, error, state, revision }, persisted
  #syncs = {}

  // this XO, as it records itself in the pools whose global part it writes
  // (OWNER_KEY); kept in the store, never imported (importStore)
  #instance

  // the XO whose configuration was imported here, if another one: { id,
  // name, importedAt }
  #replaces

  // per pool: { at, name, serverId, records }, the running VMs of each pool
  // when XO last saw them. A pool XO loses keeps its members in the other
  // pools (fail static) as long as XO still has its server, and loses them
  // once the server is removed from XO.
  #vmCache = {}
  #vmCacheSavedAt = 0
  #syncTimer
  #syncInterval
  #syncing
  #syncAgain

  // per pool: what this XO last saw there or wrote (vdf#32), cached from
  // the store
  #seen = new Map()

  // One publish per scope and one quarantine request per VM at a time.
  #pendingWrites = new Map()

  constructor({ xo }) {
    this.#xo = xo
    registerConfigManager(xo)
  }

  async #get(key, defaultValue) {
    return (await this.#store.has(key)) ? this.#store.get(key) : defaultValue
  }

  async reloadStore() {
    this.#global = await this.#get('global')
    this.#syncs = await this.#get('syncs', {})
    this.#vmCache = await this.#get('vms', {})
    this.#instance = await this.#get('instance')
    if (this.#instance === undefined) {
      this.#instance = newInstance()
      await this.#store.put('instance', this.#instance)
    }
    this.#replaces = await this.#get('replaces')
    this.#seen = new Map()
    // the history starts with the configuration published before it was kept
    if (this.#global !== undefined && !(await this.#store.has(historyKey(GLOBAL_SCOPE)))) {
      await this.#appendHistory(GLOBAL_SCOPE, [], this.#globalEntry(this.#global, undefined))
    }
  }

  // the only setting is the opt-in, checked by the schema
  configure() {}

  async load() {
    this.#store = await this.#xo.getStore('vdf')
    await this.reloadStore()
    loadedPlugin = this
    this.#unregisterRoutes = this.#xo.registerRestRoutes(this.#routes(), '/plugins/vdf')

    // members of global groups follow XAPI events (tags, power state, IPs,
    // VIF locking), and a pool that was unreachable catches up
    this.#xo.objects.on('finish', this.#scheduleSync)
    this.#syncInterval = setInterval(() => {
      this.#scheduleSync()
      this.reportHealth()
    }, SYNC_RETRY_MS)
    this.#scheduleSync()

    this.#xo.on(RESERVED_TAG_CHANGE_EVENT, this.#onReservedTagChange)
    this.#xo.on(RESERVED_TAGS_STRIPPED_EVENT, this.#onReservedTagsStripped)

    // a protected VM doesn't start on, or move to, a host that can't enforce
    if (this.#xo.registerPlacementGuard === undefined) {
      log.warn('this xo-server has no placement guards: protected VMs may start where the firewall cannot enforce')
    } else {
      this.#unregisterPlacementGuard = this.#xo.registerPlacementGuard({
        name: 'firewall',
        bypassRight: BYPASS_RIGHT,
        check: this.#placementCheck,
        mayBypass: async ({ user, pool }) => this.#checker(user)(pool.id, 'publish'),
      })
    }
  }

  unload() {
    this.#agentIncidents = undefined
    if (loadedPlugin === this) {
      loadedPlugin = undefined
    }
    this.#unregisterRoutes?.()
    this.#unregisterRoutes = undefined
    this.#unregisterPlacementGuard?.()
    this.#unregisterPlacementGuard = undefined
    this.#xo.objects.removeListener('finish', this.#scheduleSync)
    this.#xo.removeListener(RESERVED_TAG_CHANGE_EVENT, this.#onReservedTagChange)
    this.#xo.removeListener(RESERVED_TAGS_STRIPPED_EVENT, this.#onReservedTagsStripped)
    clearInterval(this.#syncInterval)
    clearTimeout(this.#syncTimer)
  }

  #previousHealth = new Map()
  #agentIncidents

  // Reuse the minute health pass and the UI's existing capabilities poll.
  // Cache incidents only, never a user's rights or the response.
  async #agentAlerts(user) {
    if (this.#agentIncidents === undefined) this.reportHealth()
    const can = this.#checker(user)
    const result = []
    const byPool = groupBy([...(this.#agentIncidents?.values() ?? [])], 'poolId')
    for (const [poolId, alerts] of byPool) {
      const xapi = this.#connectedXapi(poolId)
      if (xapi && !this.#isDisabled(poolId, xapi) && (await can(poolId, 'read'))) result.push(...alerts)
    }
    return result
  }

  // Use XO's current objects once per retry interval, including during
  // quiet periods. No extra XAPI calls. Only alert on state transitions.
  reportHealth() {
    try {
      const next = new Map()
      const incidents = new Map()
      for (const [poolId, hosts] of groupBy(this.#objectsByType('host'), '$pool')) {
        const xapi = this.#connectedXapi(poolId)
        const config = xapi?.pool?.other_config
        if (!config || this.#isDisabled(poolId, xapi) || !managesVdf(config, hosts)) continue
        const policy = publishedPolicy(config)
        const revision = publicationId(config, policy.text)
        for (const host of hosts) {
          if (host.power_state !== 'Running') continue
          const status = hostStatus(host.otherConfig)
          let { state } = hostEnforcement(host, status, policy.docId)
          if (
            state === 'up-to-date' &&
            (status.applying ||
              status.handoffWaiting ||
              status.shadowed?.length ||
              (revision !== undefined && (status.desiredRevision !== revision || status.appliedRevision !== revision)))
          )
            state = 'pending'
          const previous = this.#previousHealth.get(host.id) ?? 'up-to-date'
          if (previous !== state) {
            const data = { poolId, hostId: host.id, state, previous, docId: policy.docId }
            if (state === 'up-to-date') log.info('firewall agent recovered', data)
            else log.warn('firewall agent needs attention', data)
            this.#xo.emit('xo:audit', 'vdfHealth', data)
          }
          if (state === 'missing' || state === 'stopped' || state === 'stale') {
            const previousIncident = this.#agentIncidents?.get(host.id)
            incidents.set(host.id, {
              id: previousIncident?.poolId === poolId ? previousIncident.id : randomUUID(),
              poolId,
              host: host.name_label || host.id,
              state,
            })
          }
          next.set(host.id, state)
        }
      }
      this.#agentIncidents = incidents
      this.#previousHealth = next
    } catch (error) {
      log.warn('checking firewall agent health', { error })
    }
  }

  // one sync pass now, as the timer runs it (tests, and measuring its cost,
  // vdf#42)
  async syncNow() {
    clearTimeout(this.#syncTimer)
    this.#syncTimer = undefined
    await this.#sync()
  }

  // HOSTS THAT CAN'T ENFORCE (vdf#141 follow-up): XO refuses to start a
  // protected VM on, or move it to, a host whose agent can't enforce
  // (xo-server's placement guards), and says where one runs anyway (started
  // or moved outside XO: xe, another XO, HA, an evacuation).

  // What the firewall enforces in a pool: the document published there and,
  // for a pool in this XO's scope that holds this XO's global part, the
  // global configuration as it will be written there; and the published id.
  #poolDocuments(poolId, xapi) {
    const published = publishedPolicy(xapi.pool?.other_config ?? {})
    const documents = [published.document]
    if (this.#isInScope(poolId) && this.#otherOwner(xapi) === undefined) {
      documents.push(compose(emptyDocument(), this.#global.document))
    }
    return { docId: published.docId, documents, publishedText: published.text }
  }

  // A VM's interfaces by their network's tags in the pool it runs in or
  // goes to: a migration's mapping (vifNetworks) wins, a VIF keeps its
  // network in its own pool; elsewhere unknown, as a network without tags.
  #interfacesIn(vm, poolId, vifNetworks) {
    return this.#vifsOf(vm).map(vif => {
      const networkId = vifNetworks?.[vif.id] ?? (vm.$pool === poolId ? vif.$network : undefined)
      const network = networkId === undefined ? undefined : this.#networkOf({ $network: networkId })
      return { netTags: network?.tags ?? [] }
    })
  }

  #protections(vm, poolId, documents, vifNetworks) {
    return vmProtections({ tags: vm.tags ?? [], ifaces: this.#interfacesIn(vm, poolId, vifNetworks), documents })
  }

  // the enabled, running hosts of a pool XAPI could start or resume a VM
  // on (VM.get_possible_hosts); all of them if XAPI can't tell
  async #possibleHosts(xapi, vm, poolId) {
    const hosts = this.#poolHosts(poolId).filter(host => host.enabled !== false && host.power_state === 'Running')
    let possible
    try {
      possible = new Set(await xapi.call('VM.get_possible_hosts', vm._xapiRef))
    } catch (error) {
      log.warn('the hosts a VM could start on are unknown: checking every host of its pool', { vm: vm.id, error })
      return hosts
    }
    return hosts.filter(host => possible.has(host._xapiRef))
  }

  #poolHosts(poolId) {
    return this.#objectsByType('host').filter(host => host.$pool === poolId)
  }

  // The placement guard: why a VM the firewall protects in the pool may not
  // run on the host, if it may not. Without a host (XAPI picks one), every
  // host it could land on must enforce. What XO can't read (a pool it isn't
  // connected to, a halted host XAPI refuses anyway) is not known to be
  // broken: let through. In a pool without VDF (managesVdf), a start, a
  // resume or a migration within it loses no protection: let through; a VM
  // moving into it from another pool is decided as anywhere else.
  #placementCheck = async ({ operation, vm, host, pool, vifNetworks }) => {
    const xapi = this.#connectedXapi(pool.id)
    if (xapi === undefined) {
      return
    }
    const intoPool = operation === 'migrate' && vm.$pool !== pool.id
    if (!intoPool && !managesVdf(xapi.pool?.other_config, this.#poolHosts(pool.id))) {
      return
    }
    const { docId: publishedDocId, documents, publishedText } = this.#poolDocuments(pool.id, xapi)
    if (this.#protections(vm, pool.id, documents, vifNetworks).length === 0) {
      return
    }
    const now = Date.now()
    // A receipt-bearing publication opts protected placements into exact
    // acknowledgement. Existing workloads may still be on the last good
    // policy, so keep hostEnforcement's reporting semantics unchanged.
    const config = xapi.pool?.other_config
    const revision = publicationId(config, publishedText)
    const enforcementOf = host_ => {
      const status = hostStatus(host_.otherConfig)
      const health = hostEnforcement(host_, status, publishedDocId, now)
      if (!health.enforces || revision === undefined) return health
      if (
        health.state !== 'up-to-date' ||
        status.applying ||
        status.handoffWaiting ||
        status.shadowed?.length ||
        status.desiredRevision !== revision ||
        status.appliedRevision !== revision
      ) {
        return {
          enforces: false,
          reason: `the firewall agent on host "${host_.name_label ?? host_.id}" has not confirmed revision ${revision} (${health.state === 'up-to-date' ? 'pending' : health.state})`,
        }
      }
      return health
    }

    if (host !== undefined) {
      const enforcement = host.power_state === 'Running' ? enforcementOf(host) : undefined
      return enforcement === undefined || enforcement.enforces ? undefined : { host, reason: enforcement.reason }
    }

    const candidates = (await this.#possibleHosts(xapi, vm, pool.id)).map(host_ => ({
      host: host_,
      enforcement: enforcementOf(host_),
    }))
    const failing = candidates.filter(({ enforcement }) => !enforcement.enforces)
    if (failing.length === 0) {
      return
    }
    const working = candidates
      .filter(({ enforcement }) => enforcement.enforces)
      .map(({ host: host_ }) => `"${host_.name_label ?? host_.id}"`)
    return {
      reason:
        `XAPI could pick a host where the firewall can't protect it: ${failing.map(({ enforcement }) => enforcement.reason).join('; ')}` +
        (working.length === 0 ? '' : ` (pick a host where it can: ${working.join(', ')})`),
    }
  }

  // Per pool the user may read, the running hosts that can't enforce while
  // VMs the firewall protects run there, with them. None
  // in a pool without VDF (managesVdf): nothing was ever filtered there.
  async #unenforced(user) {
    const can = this.#checker(user)
    const now = Date.now()
    // running, as XO 6 counts exposed VMs: a paused one exchanges nothing
    const vmsByHost = groupBy(
      this.#objectsByType('VM').filter(vm => vm.power_state === 'Running'),
      '$container'
    )
    const hostsByPool = groupBy(this.#objectsByType('host'), '$pool')
    const pools = []
    for (const pool of this.#pools()) {
      const hosts = hostsByPool.get(pool.id) ?? []
      const xapi = this.#connectedXapi(pool.id)
      if (xapi === undefined || !managesVdf(xapi.pool?.other_config, hosts) || !(await can(pool.id, 'read'))) {
        continue
      }
      const { docId: publishedDocId, documents } = this.#poolDocuments(pool.id, xapi)
      const unenforced = []
      for (const host of hosts) {
        if (host.power_state !== 'Running') {
          continue
        }
        const { enforces, state, reason, since } = hostEnforcement(
          host,
          hostStatus(host.otherConfig),
          publishedDocId,
          now
        )
        const exposed = enforces
          ? []
          : (vmsByHost.get(host.id) ?? []).filter(vm => this.#protections(vm, pool.id, documents).length > 0)
        if (exposed.length > 0) {
          unenforced.push({
            id: host.id,
            name: host.name_label,
            state,
            reason,
            ...(since === undefined ? {} : { since }),
            vms: exposed.map(vm => ({ id: vm.id, name: vm.name_label })),
          })
        }
      }
      if (unenforced.length > 0) {
        pools.push({ id: pool.id, name: pool.name_label, hosts: unenforced })
      }
    }
    return { pools }
  }

  // GLOBAL CONFIGURATION

  #objectsByType(type) {
    // XO's type index is absent when there are no objects of this type.
    return Object.values(
      this.#xo.getObjectsByType === undefined
        ? this.#xo.getObjects({ filter: { type } })
        : (this.#xo.getObjectsByType(type) ?? {})
    )
  }

  #pools() {
    return this.#objectsByType('pool')
  }

  #connectedXapi(poolId) {
    try {
      return this.#withPool(this.#xo.getXapi(poolId), poolId)
    } catch {
      return undefined
    }
  }

  // the pool of each Xapi this plugin uses, to record what it writes there
  // (vdf#32)
  #xapiPools = new WeakMap()

  #withPool(xapi, poolId) {
    if (xapi !== undefined && xapi !== null) {
      this.#xapiPools.set(xapi, poolId)
    }
    return xapi
  }

  #vifsOf = vm =>
    (vm.VIFs ?? []).flatMap(id => {
      try {
        return [this.#xo.getObject(id, 'VIF')]
      } catch {
        return []
      }
    })

  #networkOf = vif => {
    try {
      return this.#xo.getObject(vif.$network, 'network')
    } catch {
      return undefined
    }
  }

  #hostOf(hostId) {
    try {
      return this.#xo.getObject(hostId, 'host')
    } catch {
      return undefined
    }
  }

  // The VDF locks the host of a running VM enforces (vdf#41), from what
  // its agent reports (none on a host XO doesn't know or that isn't
  // running): each host's status read once per pass
  #enforcementOf(now = Date.now()) {
    const byHost = new Map()
    return vm => {
      if (!byHost.has(vm.$container)) {
        const host = this.#hostOf(vm.$container)
        byHost.set(
          vm.$container,
          host === undefined
            ? undefined
            : vdfLockEnforcement(hostStatus(host.otherConfig), { now, live: host.power_state === 'Running' })
        )
      }
      return byHost.get(vm.$container)
    }
  }

  #withPeerWarnings(result, document, records) {
    if (!result.ok && !result.published) return result
    try {
      const risks = staticPeerRisks(document, records)
      return risks.length ? { ...result, staticPeerRisks: risks } : result
    } catch (error) {
      // The write may already have succeeded. Preserve its receipt.
      log.warn('checking static peer addresses', { error })
      return { ...result, warnings: [...(result.warnings ?? []), 'Unable to verify IP locking for static peers.'] }
    }
  }

  #recordsForWarnings(poolId) {
    return runningVmRecords(
      this.#objectsByType('VM').filter(vm => vm.$pool === poolId),
      this.#vifsOf,
      this.#networkOf,
      this.#enforcementOf()
    )
  }

  #runningRecords() {
    return runningVmRecords(this.#objectsByType('VM'), this.#vifsOf, this.#networkOf, this.#enforcementOf())
  }

  // Include the last known VMs of pools XO lost, after the connected VMs.
  #inventory(pools = this.#pools(), records = this.#runningRecords(), cache = this.#vmCache) {
    const connected = new Set(pools.map(pool => pool.id))
    const lostPools = []
    for (const [id, entry] of Object.entries(cache)) {
      if (!connected.has(id)) {
        lostPools.push({ id, name: entry.name, seenAt: entry.at })
        for (const record of entry.records) {
          records.push({ ...record, stale: true, seenAt: entry.at })
        }
      }
    }
    return { pools, records, lostPools }
  }

  // Refreshes the saved VMs of the connected pools, and forgets the pools
  // whose server was removed from XO: their members are known gone.
  async #refreshVmCache() {
    const pools = this.#pools()
    const records = this.#runningRecords()
    const byPool = groupBy(records, 'pool')
    const cache = {}
    for (const pool of pools) {
      let serverId
      try {
        serverId = this.#xo.getXenServerIdByObject(pool)
      } catch {}
      cache[pool.id] = {
        at: Date.now(),
        name: pool.name_label,
        serverId,
        ...(this.#isDisabled(pool.id) ? { disabled: true } : {}),
        records: byPool.get(pool.id) ?? [],
      }
    }
    const servers = new Set((await this.#xo.getAllXenServers?.())?.map(server => server.id))
    for (const [poolId, entry] of Object.entries(this.#vmCache)) {
      if (cache[poolId] === undefined && servers.has(entry.serverId)) {
        cache[poolId] = entry
      }
    }
    const withoutTimes = cache_ => Object.entries(cache_).map(([poolId, { at, ...entry }]) => [poolId, entry])
    const changed = !isDeepStrictEqual(withoutTimes(cache), withoutTimes(this.#vmCache))
    this.#vmCache = cache
    if (changed || Date.now() - this.#vmCacheSavedAt > VM_CACHE_SAVE_MS) {
      this.#vmCacheSavedAt = Date.now()
      await this.#store.put('vms', cache).catch(error => log.warn('saving VMs', { error }))
    }
    return this.#inventory(pools, records, cache)
  }

  // global members, and what their IPs share with other VMs
  #analysis(global = this.#global?.document, scope = this.#global?.scope, records) {
    if (global === undefined) {
      return { members: {}, conflicts: [], overlaps: [] }
    }
    records ??= this.#inventory().records
    scope = this.#effectiveScope(scope, records)
    const members = globalMembers({ global, records, scope })
    const duplicates = duplicateAddresses(records)
    const conflicts = memberConflicts(members, duplicates)
    return {
      members,
      conflicts,
      overlaps: addressOverlaps(duplicates, scope),
      remoteIps: prepareRemoteIps(members, conflicts),
    }
  }

  // the document a pool must hold: its own part, plus the global
  // configuration when it's in scope
  #composeFor(poolId, local, { global = this.#global, analysis = this.#analysis() } = {}) {
    const isInScope = global !== undefined && inScope(global.scope, poolId)
    return compose(local, isInScope ? global.document : null, isInScope ? analysis.remoteIps(poolId) : {})
  }

  #isInScope(poolId) {
    return this.#global !== undefined && inScope(this.#global.scope, poolId) && !this.#isDisabled(poolId)
  }

  // the XO whose global configuration the pool holds, if not this one
  #otherOwner(xapi) {
    const owner = poolOwner(xapi.pool?.other_config)
    return owner !== undefined && owner.id !== this.#instance.id ? owner : undefined
  }

  // pool routes: what the user sent, with XO's global part in place of
  // whatever global part it holds (or, in a pool another XO owns, with the
  // global part it holds)
  #poolDocument(poolId, text) {
    if (this.#isDisabled(poolId)) {
      return { error: 'This pool is disabled. An XO administrator must restore it before publishing.' }
    }
    let document
    try {
      document = JSON.parse(text)
    } catch {
      return { text } // the agent reports the parse error
    }
    const xapi = this.#getXapi(poolId)
    const composed =
      this.#otherOwner(xapi) === undefined
        ? this.#composeFor(poolId, document)
        : keepGlobalPart(document, publishedPolicy(xapi.pool.other_config ?? {}).document)
    // in scope, or holding another XO's global part: the earliest tiers are
    // the global configuration's (vdf#21)
    const globalScope = this.#isInScope(poolId) || hasGlobalPart(composed)
    const errors = checkLocalDocument(document, { globalScope })
    if (errors.length > 0) {
      return { error: errors.join('; ') }
    }
    return { text: serialize(composed) }
  }

  async #claim(xapi) {
    const owner = { ...this.#instance, since: new Date().toISOString() }
    await this.#expectOwn(xapi, { owner })
    return xapi.pool.update_other_config(OWNER_KEY, JSON.stringify(owner))
  }

  // Makes this XO the owner of the pool's global part, if its owner is
  // still the one the user saw (expectedOwner, '' for none). Refused, unless
  // dropGlobal, when this XO would write the pool without the global part
  // it holds: no global configuration here (a fresh XO in place of a lost
  // one, vdf#81), or the pool out of its scope
  #takeOver(poolId, expectedOwner, { dropGlobal = false } = {}) {
    const xapi = this.#getXapi(poolId)
    return this.#serialized(poolId, async () => {
      const previous = poolOwner(xapi.pool.other_config)
      if ((previous?.id ?? '') !== expectedOwner) {
        return {
          conflict: true,
          owner: previous ?? null,
          error: `the pool's owner changed meanwhile (${previous?.name ?? 'none'} now): look again before taking it over`,
        }
      }
      const held = publishedPolicy(xapi.pool.other_config ?? {}).document
      if (!dropGlobal && held != null && hasGlobalPart(held) && !this.#isInScope(poolId)) {
        const from = previous?.name ?? 'another XO'
        return {
          conflict: true,
          dropsGlobal: true,
          owner: previous ?? null,
          error:
            this.#global === undefined
              ? `this XO has no global configuration: taking the pool over would remove the global rules it holds from ${from}. Recover that configuration first`
              : `the pool isn't in this XO's global scope: taking it over would remove the global rules it holds from ${from}. Add it to the scope first`,
        }
      }
      await this.#claim(xapi)
      log.info('pool taken over for the global configuration', { pool: poolId, previous })
      this.#scheduleSync()
      return { previous: previous ?? null }
    })
  }

  // Publishes a pool's document and, once it's written, records this XO as
  // the owner of the pool's global part when it wrote the first one (or
  // forgets it when it removed it): a refused publish claims nothing.
  // Another XO's ownership is only changed by a take over. Callers hold the
  // pool's lock (#serialized). The agent refuses a document some host's
  // agent can't enforce as written (vdf#2: lacking, refused) unless forced:
  // not ok then, its refusal as the error.
  async #publishOnPool(xapi, text, { force = false } = {}) {
    let document = null
    try {
      document = JSON.parse(text)
    } catch {}
    const writesGlobal = hasGlobalPart(document)
    const result = await this.#onMaster(xapi, 'publish', force ? { policy: text, force: 'true' } : { policy: text })
    if (typeof result.refused === 'string' && result.refused !== '' && !result.published) {
      return { ...result, ok: false, error: result.refused }
    }
    if (result.published) {
      // what XAPI's events will bring (vdf#32)
      await this.#expectOwn(xapi, {
        docIds: [...new Set([docId(text), result.document].filter(id => typeof id === 'string' && id !== ''))],
      })
      const owner = poolOwner(xapi.pool.other_config)
      if (writesGlobal && owner === undefined) {
        await this.#claim(xapi)
      } else if (!writesGlobal && owner?.id === this.#instance.id) {
        await this.#expectOwn(xapi, { owner: null })
        await xapi.pool.update_other_config(OWNER_KEY, null)
      }
    }
    return result
  }

  // Writes the global part a pool must hold, in the pool's lock and from
  // what the pool holds at that moment: a pool publish that landed meanwhile
  // is kept, and an owner that changed meanwhile is respected. XAPI has no
  // compare-and-set on other_config, so a window remains between this read
  // and the agent's write, as short as the agent call.
  #syncPool(poolId, analysis) {
    return this.#serialized(poolId, async readPolicy => {
      const xapi = this.#connectedXapi(poolId)
      if (xapi === undefined) {
        return { ok: false, unreachable: true, error: 'XO is not connected to this pool' }
      }
      if (this.#isDisabled(poolId, xapi)) {
        return { ok: true, state: 'out-of-scope', unchanged: true, disabled: true }
      }
      const owner = this.#otherOwner(xapi)
      if (owner !== undefined) {
        return { ok: false, otherXo: true, owner: owner.name }
      }
      const published = readPolicy(xapi.pool.other_config ?? {})
      const expected = this.#composeFor(poolId, published.document, { analysis })
      const state = poolSyncState({
        inScope: inScope(this.#global.scope, poolId),
        published: published.document,
        expected,
      })
      if (state === 'in-sync' || state === 'out-of-scope') {
        // a global part this XO wrote before it recorded itself as the owner
        if (
          state === 'in-sync' &&
          hasGlobalPart(published.document) &&
          poolOwner(xapi.pool.other_config) === undefined
        ) {
          await this.#claim(xapi)
        }
        return { ok: true, state, unchanged: true }
      }
      // a pool the global publish was forced on (vdf#2) stays forced for
      // this revision: its new members are written the same way
      const force = this.#global?.forcePools?.includes(poolId) === true
      const result = await this.#publishOnPool(xapi, serialize(expected), { force })
      if (result.published) {
        await this.#recordSyncWrite(poolId, published, { docId: result.document, document: expected }).catch(error =>
          log.warn('recording the sync', { pool: poolId, error })
        )
      }
      return { ...result, state }
    })
  }

  async #globalStatus(user) {
    const { pools, records, lostPools } = await this.#refreshVmCache()
    const global = this.#global
    const analysis = this.#analysis(global?.document, global?.scope, records)
    const admin = isAdmin(user)
    // a pool XO lost is no XO object any more: no ACL nor privilege can be
    // evaluated on it (XO core throws no such object), administrators only
    const lostIds = new Set(lostPools.map(pool => pool.id))
    const can = this.#checker(user)
    const canView = poolId => (lostIds.has(poolId) ? admin : can(poolId, 'read'))
    const poolName = Object.fromEntries([
      ...lostPools.map(pool => [pool.id, pool.name]),
      ...pools.map(pool => [pool.id, pool.name_label]),
    ])
    const connected = pools.map(pool => {
      const xapi = this.#connectedXapi(pool.id)
      const base = {
        id: pool.id,
        name: pool.name_label,
        inScope: this.#isInScope(pool.id),
        ...(this.#isDisabled(pool.id, xapi) ? { disabled: true } : {}),
      }
      if (xapi === undefined) {
        return { ...base, state: 'unreachable', sync: this.#syncs[pool.id] }
      }
      const published = publishedPolicy(xapi.pool?.other_config ?? {})
      const owner = this.#otherOwner(xapi)
      if (owner !== undefined) {
        return {
          ...base,
          docId: published.docId,
          state: 'other-xo',
          owner: owner.name,
          ownerId: owner.id,
          sync: this.#syncs[pool.id],
        }
      }
      if (base.disabled) {
        return { ...base, docId: published.docId, state: 'out-of-scope' }
      }
      const expected = this.#composeFor(pool.id, published.document, { analysis })
      // a pool in scope whose own policies came before the global ones
      // (vdf#21): it holds the global part, but can't publish until moved
      const reservedTiers = base.inScope ? reservedTierPolicies(published.document) : []
      return {
        ...base,
        docId: published.docId,
        state:
          global === undefined ? 'out-of-scope' : poolSyncState({ ...base, published: published.document, expected }),
        ...(reservedTiers.length > 0 ? { reservedTiers } : {}),
        sync: this.#syncs[pool.id],
      }
    })
    // Use the same document id for the state and the last change made
    // there outside this XO (vdf#32).
    await Promise.all(
      connected.map(async pool => {
        const outside = await this.#outsideOf(pool.id, pool.docId)
        if (outside !== undefined) {
          pool.outside = outside
        }
      })
    )
    const lost = lostPools.map(({ id, name, seenAt }) => ({
      id,
      name,
      inScope: this.#isInScope(id),
      ...(this.#isDisabled(id) ? { disabled: true } : {}),
      state: 'unreachable',
      seenAt,
      sync: this.#syncs[id],
    }))
    const visible = new Set()
    for (const pool of [...connected, ...lost]) {
      if (await canView(pool.id)) {
        visible.add(pool.id)
      }
    }
    const withPoolName = vm => ({ ...vm, poolName: poolName[vm.pool] })
    // members from a pool another XO owns (vdf#30): they count here, but
    // their pool never gets this XO's global policies
    const otherXo = Object.fromEntries(
      connected.filter(pool => pool.owner !== undefined).map(pool => [pool.id, pool.owner])
    )
    const withOrigin = member =>
      otherXo[member.pool] === undefined
        ? withPoolName(member)
        : { ...withPoolName(member), otherXo: otherXo[member.pool] }
    return {
      document: global?.document ?? emptyDocument(),
      revision: global?.revision ?? 0,
      scope: global?.scope ?? { all: true },
      publishedAt: global?.publishedAt,
      publishedBy: global?.publishedBy,
      canEdit: admin,
      instance: this.#instance,
      // the XO whose configuration was imported here: its pools stay its own
      // until taken over
      replaces: this.#replaces,
      pools: [...connected, ...lost].filter(pool => visible.has(pool.id)),
      members: Object.fromEntries(
        Object.entries(analysis.members).map(([name, list]) => [
          name,
          list.filter(member => visible.has(member.pool)).map(withOrigin),
        ])
      ),
      // a member's IP another VM holds too: left out of the other pools
      conflicts: analysis.conflicts
        .filter(conflict => visible.has(conflict.member.pool))
        .map(conflict => ({
          ...conflict,
          member: withPoolName(conflict.member),
          holders: conflict.holders.map(withPoolName),
        })),
      // the same IP in two pools in scope: they may not share an address space
      overlaps: analysis.overlaps
        .filter(overlap => overlap.holders.every(holder => visible.has(holder.pool)))
        .map(overlap => ({ ...overlap, holders: overlap.holders.map(withPoolName) })),
    }
  }

  // Every pool in scope (and every pool still holding a global part)
  // checks its new document with its master's agent: nothing is published
  // unless every reachable one accepts it. Unreachable pools, and pools
  // another XO owns, are reported; the former catch up once XO reaches them
  // again, the latter once taken over.
  async #checkGlobal(text, scope, forcePools = []) {
    let document
    try {
      document = JSON.parse(text)
    } catch (error) {
      return { ok: false, error: `invalid JSON: ${error.message}`, pools: [] }
    }
    const errors = checkGlobalDocument(document)
    if (errors.length > 0) {
      return { ok: false, error: errors[0], pools: [] }
    }
    const { pools: connected, records, lostPools } = await this.#refreshVmCache()
    // a pool XO doesn't know (a typo, a pool removed from XO) would never
    // get the configuration, unnoticed
    const known = new Set([...connected, ...lostPools].map(pool => pool.id))
    const unknown = (scope?.all === true ? [] : (scope?.pools ?? [])).filter(id => !known.has(id))
    if (unknown.length > 0) {
      return { ok: false, error: `unknown pool in the scope: ${unknown.join(', ')}`, pools: [] }
    }
    const global = { document, scope }
    const analysis = this.#analysis(document, scope, records)
    const byPool = groupBy(records, 'pool')
    const lost = lostPools
      .filter(pool => inScope(scope, pool.id) && !this.#isDisabled(pool.id))
      .map(pool => ({
        id: pool.id,
        name: pool.name,
        inScope: true,
        ok: false,
        unreachable: true,
        error: 'XO is not connected to this pool',
      }))
    const pools = await Promise.all(
      connected.map(async pool => {
        const base = { id: pool.id, name: pool.name_label, inScope: inScope(scope, pool.id) }
        const xapi = this.#connectedXapi(pool.id)
        if (xapi === undefined) {
          return { ...base, ok: false, unreachable: true, error: 'XO is not connected to this pool' }
        }
        if (this.#isDisabled(pool.id, xapi)) {
          return { ...base, inScope: false, disabled: true, ok: true, skipped: true }
        }
        const owner = this.#otherOwner(xapi)
        if (owner !== undefined) {
          return base.inScope
            ? {
                ...base,
                ok: false,
                otherXo: true,
                owner: owner.name,
                error: `the pool holds the global configuration of another XO (${owner.name}): take it over to write this one there`,
              }
            : { ...base, ok: true, skipped: true }
        }
        const published = publishedPolicy(xapi.pool?.other_config ?? {})
        const next = this.#composeFor(pool.id, published.document, { global, analysis })
        const state = poolSyncState({ ...base, published: published.document, expected: next })
        if (state === 'out-of-scope') {
          return { ...base, ok: true, skipped: true }
        }
        // The pool's own policies in the tiers kept for global policies
        // (vdf#21) would decide before them. A pool entering the scope with
        // some is refused: the publish would claim a guardrail the pool
        // doesn't have. A pool already holding the global part is only
        // warned about, so that one pool can't hold back a change of the
        // global policies (it gets them anyway, and can't publish its own
        // until moved).
        const reservedTiers = base.inScope ? reservedTierPolicies(published.document) : []
        const entering = !(this.#isInScope(pool.id) && hasGlobalPart(published.document))
        if (reservedTiers.length > 0 && entering) {
          return {
            ...base,
            ok: false,
            reservedTiers,
            error: `own policies of this pool in the emergency or securityops tier would decide before the global policies: move ${reservedTiers.map(name => `"${name}"`).join(', ')} to networkops or a later tier in the pool's firewall first`,
          }
        }
        try {
          const text = serialize(next)
          let result = this.#withPeerWarnings(
            await this.#onMaster(xapi, 'check', { policy: text }),
            next,
            () => byPool.get(pool.id) ?? []
          )
          // hosts whose agent can't enforce the pool's document as written
          // (vdf#2): the pool refuses unless the publish is forced on it
          if (result.ok && Array.isArray(result.lacking) && result.lacking.length > 0) {
            result = forcePools.includes(pool.id)
              ? { ...result, force: true }
              : { ...result, ok: false, error: result.refused ?? 'some hosts lack what the document needs' }
          }
          if (reservedTiers.length > 0) {
            result.reservedTiers = reservedTiers
            result.warnings = [
              ...(result.warnings ?? []),
              `own policies of this pool in the emergency or securityops tier decide before the global policies: ${reservedTiers.map(name => `"${name}"`).join(', ')}. The pool can't publish until they're moved to networkops or a later tier.`,
            ]
          }
          // the pool's own part, for XO 6's review: a global default that
          // decides for a pool policy's (vdf#27)
          return base.inScope
            ? { ...base, ...result, own: localPart(published.document), text }
            : { ...base, ...result, text }
        } catch (error) {
          return { ...base, ok: false, error: error.message }
        }
      })
    )
    const all = [...pools, ...lost]
    const ok = all.every(pool => pool.ok || pool.unreachable || pool.otherXo)
    return {
      ok,
      pools: all.map(({ text, ...pool }) => pool),
      texts: Object.fromEntries(pools.map(pool => [pool.id, pool.text])),
    }
  }

  // a failed write is retried from retryAt on (sync: SYNC_RETRY_MS later)
  #recordSync(poolId, sync) {
    this.#syncs = { ...this.#syncs, [poolId]: { at: Date.now(), ...sync } }
    this.#store.put('syncs', this.#syncs).catch(error => log.warn('saving syncs', { error }))
  }

  // one publish at a time per scope: a compare-and-swap must see what the
  // previous publish wrote. Taking a pool's lock also looks for changes made
  // outside this XO since it last looked (vdf#32).
  #serialized(scopeId, fn) {
    return this.#enqueue(scopeId, scopeId === GLOBAL_SCOPE ? fn : () => this.#watched(scopeId, fn))
  }

  #enqueue(key, run) {
    const previous = this.#pendingWrites.get(key) ?? Promise.resolve()
    const next = previous.then(run, run)
    const settled = next.catch(() => {})
    this.#pendingWrites.set(key, settled)
    settled.then(() => {
      if (this.#pendingWrites.get(key) === settled) {
        this.#pendingWrites.delete(key)
      }
    })
    return next
  }

  // CHANGES OUTSIDE THIS XO (vdf#32, vdf#20): another XO, xe, `vdf-agent
  // publish`, or a copy of this XO (a cloned XO VM, same identity) wrote the
  // pool's document or its owner. Looked for when the pool's lock is taken:
  // by each sync pass (at most every 5 s, at least every minute) and before
  // each of this XO's writes. What the pool holds then is compared with what
  // this XO last saw there (store key seen:<pool id>: the document's id, its
  // global part's id, the owner), and a difference this XO didn't write is
  // an outside change.
  //
  // XO's cache of the pool record follows XAPI's events, which arrive after
  // a write returns: what this XO writes is recorded as expected (`expect`:
  // the document ids and owners it wrote, the latest last), and an
  // observation equal to one of them is this XO's own write, whenever it
  // shows up.

  async #seenOf(poolId) {
    if (!this.#seen.has(poolId)) {
      // the records 9234eab3 wrote held the document: not needed any more
      const { document: _, ...seen } = (await this.#get(seenKey(poolId), null)) ?? {}
      this.#seen.set(poolId, seen.docId === undefined ? null : seen)
    }
    return this.#seen.get(poolId)
  }

  async #saveSeen(poolId, seen) {
    this.#seen.set(poolId, seen)
    await this.#store.put(seenKey(poolId), seen)
  }

  // Records what this XO is writing in a pool: a document (its id, as
  // publishedPolicy will compute it) or an owner (null: removed)
  async #expectOwn(xapi, { docIds = [], owner }) {
    const poolId = this.#xapiPools.get(xapi)
    if (poolId === undefined) {
      return
    }
    const seen = await this.#seenOf(poolId)
    if (seen === null) {
      return // not seen yet: what it holds next is its first sight
    }
    const expect = seen.expect ?? { docIds: [], owners: [] }
    await this.#saveSeen(poolId, {
      ...seen,
      expect: {
        docIds: [...expect.docIds.filter(id => !docIds.includes(id)), ...docIds].slice(-EXPECT_LENGTH),
        owners: owner === undefined ? expect.owners : [...expect.owners, ownerKey(owner)].slice(-EXPECT_LENGTH),
      },
    })
  }

  async #watched(poolId, fn) {
    // Reuse a parsed document only within this pool's lock.
    let previous
    const readPolicy = otherConfig => {
      previous = publishedPolicy(otherConfig, previous)
      return previous
    }
    await this.#noteOutside(poolId, readPolicy).catch(error =>
      log.warn('changes outside this XO', { pool: poolId, error })
    )
    return fn(readPolicy)
  }

  // a sync pass on a pool it doesn't write
  #watch(poolId) {
    return this.#serialized(poolId, async () => {})
  }

  // A change no lock of this XO made: recorded in the pool's history (its
  // document, so it can be reviewed and restored) and reported by GET policy
  // and GET /global. The same change seen again (two writers alternating)
  // only counts again.
  async #noteOutside(poolId, readPolicy) {
    const xapi = this.#connectedXapi(poolId)
    if (xapi === undefined) {
      return
    }
    const otherConfig = xapi.pool?.other_config ?? {}
    const { docId: id, document } = readPolicy(otherConfig)
    const owner = poolOwner(otherConfig)
    const seen = await this.#seenOf(poolId)
    const docChanged = id !== seen?.docId
    const ownerChanged = ownerKey(owner) !== ownerKey(seen?.owner)
    if (!docChanged && !ownerChanged) {
      return
    }

    const now = new Date().toISOString()
    const state = {
      docId: id,
      // Only a change needs a separate id for the global part.
      globalId: document == null ? '' : sha256Hex(JSON.stringify(canonical(globalPart(document))), 6),
      owner: owner === undefined ? null : { id: owner.id, name: owner.name, since: owner.since },
    }
    if (seen === null) {
      // first sight: nothing to compare with
      await this.#saveSeen(poolId, { ...state, at: now })
      return
    }

    // this XO's own writes: an expected one and the ones before it are
    // done. A write from outside supersedes this XO's pending ones: XAPI's
    // events come in order, so theirs arrived before it, unseen (a document
    // or owner they wrote coming back later is another outside change).
    // Only a write from outside that landed during this XO's own, before
    // it, gets this wrong: this XO's write then shows as an outside one.
    const expect = seen.expect ?? { docIds: [], owners: [] }
    const docIndex = docChanged ? expect.docIds.indexOf(state.docId) : -1
    const ownerIndex = ownerChanged ? expect.owners.indexOf(ownerKey(state.owner)) : -1
    const outsideDoc = docChanged && docIndex === -1
    const outsideOwner = ownerChanged && ownerIndex === -1
    const nextExpect = {
      docIds: outsideDoc ? [] : expect.docIds.slice(docIndex + 1),
      owners: outsideOwner ? [] : expect.owners.slice(ownerIndex + 1),
    }
    if (!outsideDoc && !outsideOwner) {
      await this.#saveSeen(poolId, { ...state, at: now, expect: nextExpect, outside: seen.outside })
      return
    }

    this.#audit({
      action: 'externalPolicy',
      poolId,
      outcome: 'observed',
      docId: state.docId,
      previousDocId: seen.docId,
      ownerChanged: outsideOwner,
    })
    const ours = this.#instance.id
    // unknown for a record from before the global part's id was kept
    const globalChanged = outsideDoc && seen.globalId !== undefined && state.globalId !== seen.globalId
    const entries = await this.#history(poolId)
    // the last change, past what the global sync wrote back after it
    const lastIndex = entries.findLastIndex(entry => entry.sync === undefined)
    const last = entries[lastIndex]
    let outside
    if (
      last?.outside !== undefined &&
      last.docId === state.docId &&
      isDeepStrictEqual(last.outside.owner, state.owner)
    ) {
      // seen again after this XO wrote the pool back: two writers alternate.
      // On a pool this XO owns, a document coming back with a global part
      // of its own was written by another XO with this XO's identity, or a
      // tool rewriting the pool. One without a global part (vdf-agent
      // publish of a local file, run again) is no such thing.
      outside = {
        ...last.outside,
        lastSeenAt: now,
        times: (last.outside.times ?? 1) + 1,
        sameIdentity:
          last.outside.sameIdentity ||
          (last.outside.globalChanged && state.owner?.id === ours && hasGlobalPart(document)),
      }
      entries[lastIndex] = { ...last, outside }
      await this.#store.put(historyKey(poolId), entries)
    } else {
      outside = {
        seenAt: now,
        lastSeenAt: now,
        times: 1,
        docChanged: outsideDoc,
        globalChanged,
        ownerChanged: outsideOwner,
        previousOwner: seen.owner,
        owner: state.owner,
        // the owner key rewritten with this XO's id, by another writer: only
        // an XO writes it, so one runs with this XO's identity, a copy of
        // its data (vdf#20)
        sameIdentity: outsideOwner && state.owner?.id === ours,
      }
      // the version it replaced, when this XO's history has it
      const previous = entries.findLast(entry => entry.docId === seen.docId)
      await this.#appendHistory(poolId, entries, {
        docId: state.docId,
        previousDocId: seen.docId || null,
        publishedAt: now,
        publishedBy: null,
        outside,
        summary: summarize(previous?.document == null ? null : localPart(previous.document), localPart(document)),
        document: document ?? emptyDocument(),
      })
    }
    log.warn('pool changed outside this XO', {
      pool: poolId,
      docId: state.docId,
      owner: state.owner,
      sameIdentity: outside.sameIdentity,
    })
    await this.#saveSeen(poolId, {
      ...state,
      at: now,
      expect: nextExpect,
      outside: { ...outside, docId: state.docId },
    })
  }

  // the last change made outside this XO, and whether the pool still holds it
  async #outsideOf(poolId, docId_) {
    const outside = (await this.#seenOf(poolId))?.outside
    return outside === undefined ? undefined : { ...outside, current: outside.docId === docId_ }
  }

  // HISTORY

  // the writes to the tag changes, one at a time
  #recordingTagChange = Promise.resolve()

  // Replaces the pool's tag changes with what `update(entries)` resolves
  // to, after the writes before it. Resolves to the new entries; failures
  // are logged.
  #updateTagChanges(poolId, update, what) {
    const updated = this.#recordingTagChange.then(async () => {
      const entries = await this.#get(tagChangesKey(poolId), [])
      const next = await update(entries)
      if (next !== entries) {
        await this.#store.put(tagChangesKey(poolId), next)
      }
      return next
    })
    this.#recordingTagChange = updated.catch(error => log.warn(`recording ${what}`, { poolId, error }))
    return updated
  }

  // A vdf: tag changed outside XO is kept in its pool's history; a lifted
  // quarantine is then an alert (GET policy: quarantineLifted) until the VM
  // is quarantined again, through XO or not, or someone acknowledges it.
  // Changes made through XO are left to XO's logs.
  #onReservedTagChange = change => {
    if (change.outsideXo) {
      this.#audit({
        action: change.tag === QUARANTINE_TAG ? 'externalQuarantine' : 'externalMembership',
        poolId: change.poolId,
        objectId: change.objectId,
        objectType: change.objectType,
        change: change.change,
        outcome: 'observed',
      })
    }
    const isRequarantine = change.objectType === 'VM' && change.tag === QUARANTINE_TAG && change.change === 'add'
    if (!change.outsideXo && !isRequarantine) {
      return
    }
    this.#updateTagChanges(
      change.poolId,
      entries => {
        if (isRequarantine) {
          entries = resolveLifts(entries, entry => entry.object.id === change.objectId, {
            resolution: 'requarantined',
            resolvedAt: new Date(change.timestamp).toISOString(),
          })
        }
        if (!change.outsideXo) {
          return entries
        }
        let name
        try {
          name = this.#xo.getObject(change.objectId, change.objectType).name_label
        } catch {}
        return appendEntry(entries, { id: nextEntryId(entries), ...tagChangeEntry(change, name) })
      },
      'a vdf: tag change'
    )
  }

  // The vdf: tags a new VM did not inherit, because its creator may not add
  // them, are kept beside the changes made outside XO
  #onReservedTagsStripped = stripped => {
    this.#updateTagChanges(
      stripped.poolId,
      async entries => {
        let user
        try {
          user = await this.#xo.getUser(stripped.userId)
        } catch {}
        const entry = notInheritedEntry(stripped, userLabel(user) ?? stripped.userId)
        return appendEntry(entries, { id: nextEntryId(entries), ...entry })
      },
      'the tags a new VM did not inherit'
    )
  }

  // the alert of a quarantine lifted outside XO, acknowledged by `user`
  // (already resolved: unchanged); undefined if there is no such alert
  async #acknowledgeLift(poolId, entryId, user) {
    const entries = await this.#updateTagChanges(
      poolId,
      entries =>
        resolveLifts(entries, entry => entry.id === entryId, {
          resolution: 'acknowledged',
          resolvedAt: new Date().toISOString(),
          resolvedBy: userLabel(user),
        }),
      'an acknowledgement'
    )
    const entry = entries.find(entry => entry.id === entryId)
    return entry !== undefined && isQuarantineLift(entry) ? entry : undefined
  }

  // the open alerts of VMs XO still has
  async #liftedQuarantines(poolId) {
    return liftedQuarantines(await this.#get(tagChangesKey(poolId), []), vmId => {
      try {
        this.#xo.getObject(vmId, 'VM')
        return true
      } catch {
        return false
      }
    })
  }

  // entries imported or written by an earlier version may lack an id
  async #history(scopeId) {
    const entries = await this.#get(historyKey(scopeId), [])
    return entries.map((entry, index) => (entry.id === undefined ? { id: index + 1, ...entry } : entry))
  }

  async #appendHistory(scopeId, entries, entry) {
    const next = appendEntry(entries, { id: nextEntryId(entries), ...entry })
    // Keep an active disable snapshot even if outside writes fill history.
    if (entries[0]?.disable !== undefined && next[0] !== entries[0]) {
      const current = this.#connectedXapi(scopeId)?.pool?.other_config
      if (current !== undefined && entries[0].disable.id === markerId(current)) {
        next.unshift(entries[0])
      }
    }
    await this.#store.put(historyKey(scopeId), next)
  }

  #globalEntry(global, previous) {
    const versioned = ({ document, scope }) => ({ ...document, scope })
    return {
      revision: global.revision,
      publishedAt: global.publishedAt,
      publishedBy: global.publishedBy,
      summary: summarize(previous === undefined ? null : versioned(previous), versioned(global)),
      document: global.document,
      scope: global.scope,
      ...(global.forcePools === undefined ? {} : { forcePools: global.forcePools }),
    }
  }

  // Pool history: publishes made through XO's pool routes. The first one
  // also records what the pool held before (published by another XO, or
  // with `vdf-agent publish`), so it can be restored too. Summaries count
  // the pool's own part: the global part has its own history.
  async #recordPoolPublish(poolId, before, after, user) {
    const entries = await this.#history(poolId)
    const last = entries[entries.length - 1]
    if (last !== undefined && last.disable === undefined && last.docId === after.docId) {
      return // published the same document again
    }
    let list = entries
    if (list.length === 0 && before.document != null && before.docId !== after.docId) {
      list = appendEntry(list, {
        id: 1,
        docId: before.docId,
        previousDocId: null,
        publishedAt: null,
        publishedBy: null,
        summary: summarize(null, localPart(before.document)),
        document: before.document,
      })
    }
    await this.#appendHistory(poolId, list, {
      docId: after.docId,
      previousDocId: before.docId || null,
      publishedAt: new Date().toISOString(),
      publishedBy: userLabel(user) ?? null,
      summary: summarize(before.document == null ? null : localPart(before.document), localPart(after.document)),
      document: after.document,
      ...(after.forced === undefined ? {} : { forced: after.forced }),
    })
  }

  // A pool document the global sync wrote (a global publish, new members):
  // in the pool's history too, so every version the pool held is there and
  // the next publish has the one it replaced. Successive syncs with nothing
  // in between are one entry (members change often: they would push the
  // publishes out), the version before the first one kept as its previous.
  async #recordSyncWrite(poolId, before, after) {
    let entries = await this.#history(poolId)
    if (entries.length === 0 && before.document != null) {
      entries = appendEntry(entries, {
        id: 1,
        docId: before.docId,
        previousDocId: null,
        publishedAt: null,
        publishedBy: null,
        summary: summarize(null, localPart(before.document)),
        document: before.document,
      })
    }
    const last = entries[entries.length - 1]
    const revision = this.#global?.revision
    const docId_ = after.docId ?? docId(serialize(after.document))
    if (last?.docId === docId_) {
      return
    }
    if (last?.sync !== undefined && last.docId === before.docId) {
      const previous = entries.findLast(entry => entry.docId === last.previousDocId && entry !== last)
      entries[entries.length - 1] = {
        ...last,
        docId: docId_,
        publishedAt: new Date().toISOString(),
        sync: { revision, times: (last.sync.times ?? 1) + 1 },
        summary: summarize(previous?.document == null ? null : localPart(previous.document), localPart(after.document)),
        document: after.document,
      }
      await this.#store.put(historyKey(poolId), entries)
      return
    }
    await this.#appendHistory(poolId, entries, {
      docId: docId_,
      previousDocId: before.docId || null,
      publishedAt: new Date().toISOString(),
      publishedBy: null,
      sync: { revision, times: 1 },
      summary: summarize(before.document == null ? null : localPart(before.document), localPart(after.document)),
      document: after.document,
    })
  }

  // a version, and the one it replaced (to show what it changed)
  async #historyEntry(scopeId, id, res) {
    const entries = await this.#history(scopeId)
    const index = entries.findIndex(entry => String(entry.id) === String(id))
    if (index === -1) {
      res.status(404)
      return { error: `no version ${id} in this history` }
    }
    const entry = entries[index]
    const previous =
      scopeId === GLOBAL_SCOPE
        ? entries[index - 1]
        : entries.findLast((other, otherIndex) => otherIndex < index && other.docId === entry.previousDocId)
    return { ...entry, previous: previous ?? null }
  }

  // POOL LIFECYCLE (vdf#96)

  // Keep the pool excluded between the XAPI write and its event. Once the
  // event arrives (or on reconnect), the pool key alone is authoritative.
  #pendingDisable = new Map()

  #isDisabled(poolId, xapi = this.#connectedXapi(poolId)) {
    if (xapi === undefined) {
      return this.#vmCache[poolId]?.disabled === true
    }
    const disabled = xapi.pool?.other_config?.[DISABLED_KEY] !== undefined
    if (disabled || this.#pendingDisable.get(poolId) !== xapi) {
      this.#pendingDisable.delete(poolId)
      return disabled
    }
    return true
  }

  // Scope remains the administrator's selection. An excluded pool neither
  // receives global policies nor contributes members (even while lost).
  // Its addresses still count when checking for duplicate addresses.
  #effectiveScope(scope, records) {
    const ids = new Set(records.map(record => record.pool))
    const disabled = [...ids].filter(id => this.#isDisabled(id))
    if (disabled.length === 0) {
      return scope
    }
    for (const id of disabled) {
      ids.delete(id)
    }
    return { pools: [...ids].filter(id => inScope(scope, id)) }
  }

  // REST plugin actions don't go through xo:postCall. Send only identifiers
  // and outcome to XO's existing audit trail and its optional SIEM forwarder.
  #audit(fields) {
    try {
      this.#xo.emit('xo:audit', 'vdfAction', { timestamp: Date.now(), ...fields })
    } catch (error) {
      log.warn('recording a firewall action', { error })
    }
  }

  async #audited(user, fields, perform) {
    let result
    try {
      result = await perform()
      return result
    } finally {
      const outcome =
        result == null
          ? 'unknown'
          : result.partial
            ? 'partial'
            : result.conflict
              ? 'conflict'
              : result.published === false || result.ok === false || result.error
                ? 'refused'
                : 'success'
      this.#audit({
        ...fields,
        userId: user?.id,
        userName: user?.name ?? user?.email,
        outcome,
        ...(typeof result?.document === 'string' && /^[a-f0-9]{12}$/.test(result.document)
          ? { docId: result.document }
          : {}),
        ...(typeof result?.publicationId === 'string' && /^[a-f0-9]{32}$/.test(result.publicationId)
          ? { publicationId: result.publicationId }
          : {}),
        ...(Number.isSafeInteger(result?.revision) ? { revision: result.revision } : {}),
      })
    }
  }

  #lifecycleRoute(action) {
    const disable = action === 'disable'
    return {
      endpoint: `/pools/{id}/actions/${action}`,
      method: 'post',
      description: disable
        ? 'Save the policy in history, exclude the pool from global sync and unpublish its policy keys. Quarantine tags stay in place.'
        : 'Restore this pool’s saved local rules with the current global configuration. Never forces an agent refusal.',
      tags: ['vdf'],
      params: PARAMS_ID,
      body: {
        revision: { type: 'number', description: 'Current global revision, 0 before the first global configuration' },
        ...(disable
          ? { expectedDocId: { type: 'string', description: 'Published document id from GET policy' } }
          : { id: { type: 'string', description: 'Disabled state id from GET policy' } }),
      },
      middlewares: [{ name: 'json' }],
      responses: [{ status: 200, description: 'Result (ok, error, conflict)' }],
      callback: ({ req, res, restApi, createAction }) => {
        const user = restApi.getCurrentUser({ throwUnauthenticated: false })
        if (!isAdmin(user)) {
          return forbidden(res, 'Only XO administrators can disable or restore a pool policy.')
        }
        const { id } = req.params
        this.#xo.getObject(id, 'pool')
        return createAction(
          () =>
            this.#audited(user, { action, poolId: id }, () =>
              this.#serialized(GLOBAL_SCOPE, () =>
                this.#serialized(id, async () => {
                  if (req.body.revision !== (this.#global?.revision ?? 0)) {
                    return conflict('The global configuration changed. Reload the pool.')
                  }
                  try {
                    const xapi = this.#getXapi(id)
                    const current = await readConfig(xapi)
                    // GET policy can already show our new snapshot before
                    // the pool event reaches XO. Let that event catch up
                    // on an immediate restore. Never retry a write or
                    // accept a different marker, owner or policy.
                    if (
                      !disable &&
                      this.#pendingDisable.get(id) === xapi &&
                      markerId(current) === req.body.id &&
                      xapi.pool.other_config[DISABLED_KEY] === undefined
                    ) {
                      for (const ms of [25, 50, 100, 200, 400, 800]) {
                        await sleep(ms)
                        if (xapi.pool.other_config[DISABLED_KEY] !== undefined) break
                      }
                      assertUnchanged(current, await readConfig(xapi))
                    }
                    assertUnchanged(xapi.pool.other_config, current)
                    if (current[OWNER_KEY] !== undefined && poolOwner(current)?.id !== this.#instance.id) {
                      return conflict('This XO does not own the global configuration on this pool.')
                    }
                    return disable
                      ? await this.#disablePool(id, xapi, current, req.body.expectedDocId, user)
                      : await this.#restorePool(id, xapi, current, req.body.id, user)
                  } catch (error) {
                    log.warn(action + ' pool policy', { pool: id, error })
                    return { ok: false, error: error.message, conflict: error.conflict }
                  }
                })
              )
            ),
          { sync: true, taskProperties: { name: `${action} firewall policy`, objectId: id, objectType: 'pool' } }
        )
      },
    }
  }

  async #disablePool(poolId, xapi, current, expectedDocId, user) {
    const before = publishedPolicy(current)
    if (this.#isDisabled(poolId, xapi) || before.document == null || before.docId !== expectedDocId) {
      return conflict('The pool has no matching published policy. Reload the pool.')
    }
    if (hasGlobalPart(before.document) && this.#global === undefined) {
      return conflict('Recover the global configuration first to preserve the pool’s global rules.')
    }
    // A snapshot, not an assertion that the write succeeded. If the store
    // fails, leave the pool untouched. The marker selects the snapshot.
    const disable = {
      id: randomUUID(),
      docId: before.docId,
      disabledAt: new Date().toISOString(),
      disabledBy: userLabel(user) ?? null,
    }
    const entries = await this.#history(poolId)
    await this.#appendHistory(poolId, entries, {
      disable,
      docId: before.docId,
      previousDocId: entries.at(-1)?.docId ?? null,
      publishedAt: disable.disabledAt,
      publishedBy: disable.disabledBy,
      document: before.document,
      summary: summarize(entries.length === 0 ? null : localPart(entries.at(-1).document), localPart(before.document)),
    })
    const marker = JSON.stringify({ id: disable.id })
    this.#pendingDisable.set(poolId, xapi)
    try {
      await unpublish(xapi, current, marker)
    } catch (error) {
      // A transport failure may also mean that only the reply was lost.
      const observed = await readConfig(xapi)
      if (observed[DISABLED_KEY] !== marker) {
        this.#pendingDisable.delete(poolId)
        throw error
      }
      if (hasPolicyKeys(observed) || observed[OWNER_KEY] !== current[OWNER_KEY]) {
        throw error
      }
    }
    await this.#expectOwn(xapi, { docIds: [''] }).catch(error =>
      log.warn('recording the disable', { pool: poolId, error })
    )
    await this.#refreshVmCache()
    this.#scheduleSync()
    return { ok: true }
  }

  async #restorePool(poolId, xapi, current, id, user) {
    if (!id || id !== markerId(current)) {
      return conflict('The disabled state changed. Reload the pool.')
    }
    const entries = await this.#history(poolId)
    const snapshot = entries.findLast(entry => entry.disable?.id === id)
    if (snapshot?.document == null) {
      return conflict('The saved policy is missing from this pool’s history. Recover the XO backup first.')
    }
    if (hasGlobalPart(snapshot.document) && this.#global === undefined) {
      return conflict('Recover the global configuration first to preserve the pool’s global rules.')
    }
    const globalScope = inScope(this.#global?.scope, poolId)
    const errors = checkLocalDocument(snapshot.document, { globalScope })
    if (errors.length > 0) {
      return { ok: false, error: errors.join('; ') }
    }
    const document = this.#composeFor(poolId, snapshot.document)
    const text = serialize(document)
    const expected = docId(text)
    // An interrupted restore may already have published this exact policy.
    // Never overwrite an outside publish, including unrecognised keys.
    const retry = hasPolicyKeys(current)
    if (retry && (snapshot.restoring !== expected || publishedPolicy(current).text !== text)) {
      return conflict('A policy was written while this pool was disabled. Review the pool before restoring.')
    }
    const check = await this.#onMaster(xapi, 'check', { policy: text })
    if (!check.ok || check.refused) {
      return { ok: false, error: check.refused || check.error || 'The agent refused the saved policy.' }
    }
    if (!retry) {
      snapshot.restoring = expected
      await this.#store.put(historyKey(poolId), entries)
      assertUnchanged(current, await readConfig(xapi))
      const result = await this.#publishOnPool(xapi, text)
      if (!result.published) {
        return { ok: false, error: result.error || 'The agent failed to restore the saved policy.' }
      }
    }
    const after = await readConfig(xapi)
    if (
      markerId(after) !== id ||
      publishedPolicy(after).text !== text ||
      (after[OWNER_KEY] !== undefined && poolOwner(after)?.id !== this.#instance.id)
    ) {
      return conflict('The restored policy or its owner changed. Check the pool before continuing.')
    }
    try {
      await xapi.call('pool.remove_from_other_config', xapi.pool.$ref, DISABLED_KEY)
    } catch (error) {
      if ((await readConfig(xapi))[DISABLED_KEY] !== undefined) {
        throw error
      }
    }
    const { [DISABLED_KEY]: _, ...restored } = after
    assertUnchanged(restored, await readConfig(xapi))
    this.#pendingDisable.delete(poolId)
    await this.#recordPoolPublish(poolId, { document: null }, { document, docId: expected }, user).catch(error =>
      log.warn('recording the restore', { pool: poolId, error })
    )
    this.#scheduleSync()
    return { ok: true }
  }

  // POOL PUBLISH

  // refused, nothing written, if the pool's document isn't the one the edit
  // started from
  #publishPool(poolId, { policy, expectedDocId, force = false }, user, canRead) {
    return this.#serialized(poolId, async () => {
      const xapi = this.#getXapi(poolId)
      const before = publishedPolicy(xapi.pool.other_config ?? {})
      if (expectedDocId !== undefined && expectedDocId !== before.docId) {
        return {
          ok: false,
          published: false,
          conflict: true,
          docId: before.docId,
          error: `the pool's policy changed meanwhile (${before.docId || 'nothing'} is published, the edit started from ${expectedDocId || 'nothing'}): reload it`,
          warnings: [],
        }
      }
      const { text, error } = this.#poolDocument(poolId, policy)
      if (error !== undefined) {
        return { ok: false, published: false, error, warnings: [] }
      }
      const result = await this.#publishOnPool(xapi, text, { force })
      if (result.published) {
        let document = null
        try {
          document = JSON.parse(text)
        } catch {}
        // forced past hosts lacking what it needs (vdf#2): who, and what
        const forced = result.forced === true && Array.isArray(result.lacking) ? result.lacking : undefined
        await this.#recordPoolPublish(
          poolId,
          before,
          { docId: result.document ?? docId(text), document, forced },
          user
        ).catch(error => log.warn('recording the publish', { pool: poolId, error }))
        if (canRead && document) return this.#withPeerWarnings(result, document, () => this.#recordsForWarnings(poolId))
      }
      return result
    })
  }

  #publishGlobal(body, user) {
    return this.#serialized(GLOBAL_SCOPE, () => this.#publishGlobalNow(body, user))
  }

  async #publishGlobalNow({ policy, scope, revision, forcePools = [] }, user) {
    const current = this.#global?.revision ?? 0
    if (revision !== current) {
      return {
        ok: false,
        published: false,
        conflict: true,
        revision: current,
        error:
          revision === undefined
            ? `revision is required to publish (${current} now)`
            : `the global configuration changed meanwhile (revision ${current}, edit started from ${revision}): reload it`,
        pools: [],
      }
    }
    const { texts, ...check } = await this.#checkGlobal(policy, scope, forcePools)
    if (!check.ok) {
      return { ...check, published: false }
    }
    const previous = this.#global
    // the pools forced past hosts lacking what the document needs, for this
    // revision (vdf#2): only those that lacked something
    const forced = check.pools.filter(pool => pool.force === true).map(pool => pool.id)
    this.#global = {
      document: JSON.parse(policy),
      revision: current + 1,
      scope,
      publishedAt: new Date().toISOString(),
      publishedBy: userLabel(user),
      ...(forced.length > 0 ? { forcePools: forced } : {}),
    }
    await this.#store.put('global', this.#global)
    await this.#appendHistory(
      GLOBAL_SCOPE,
      await this.#history(GLOBAL_SCOPE),
      this.#globalEntry(this.#global, previous)
    )
    // The configuration is saved first: it's what the pools must enforce,
    // and the pools a write fails on catch up from it (no rollback, which
    // would be partial too). Each pool is recomposed at write time, from
    // what it holds then and the members as they are then.
    const analysis = this.#analysis()
    const pools = await Promise.all(
      check.pools.map(async pool => {
        if (pool.skipped || pool.unreachable || pool.otherXo) {
          return pool
        }
        const { revision: newRevision } = this.#global
        try {
          const result = await this.#syncPool(pool.id, analysis)
          const ok = result.ok === true
          this.#recordSync(pool.id, {
            ok,
            error: result.error,
            revision: newRevision,
            retryAt: ok ? undefined : Date.now() + PUBLISH_RETRY_MS,
          })
          return { ...pool, ...result, ok }
        } catch (error) {
          this.#recordSync(pool.id, {
            ok: false,
            error: error.message,
            revision: newRevision,
            retryAt: Date.now() + PUBLISH_RETRY_MS,
          })
          return { ...pool, ok: false, error: error.message }
        }
      })
    )
    const ok = pools.every(pool => pool.ok || pool.unreachable || pool.otherXo)
    if (!ok) {
      this.#scheduleSync()
    }
    return {
      ok,
      published: true,
      // saved, but not written into every pool it should be: the failed ones
      // are retried within seconds
      partial: !ok,
      revision: this.#global.revision,
      pools,
    }
  }

  // at most one sync every 5 s: XAPI events can come faster than that for
  // ever, so a debounce could postpone it indefinitely
  #scheduleSync = () => {
    if (this.#syncTimer !== undefined) {
      return
    }
    this.#syncTimer = setTimeout(() => {
      this.#syncTimer = undefined
      this.#sync().catch(error => log.warn('sync', { error }))
    }, 5e3)
  }

  // Brings the pools in line with the global configuration: new members
  // of global groups (a VM tagged, started, migrated to another pool), a
  // pool that was unreachable at publish, a pool that left the scope.
  async #sync() {
    if (this.#syncing) {
      this.#syncAgain = true
      return
    }
    this.#syncing = true
    try {
      if (this.#global === undefined) {
        // nothing to write: only what changed outside this XO (vdf#32)
        for (const pool of this.#pools()) {
          await this.#watch(pool.id)
        }
        return
      }
      const { pools, records } = await this.#refreshVmCache()
      const analysis = this.#analysis(this.#global?.document, this.#global?.scope, records)
      for (const pool of pools) {
        const last = this.#syncs[pool.id]
        if (last?.ok === false && Date.now() < (last.retryAt ?? last.at + SYNC_RETRY_MS)) {
          await this.#watch(pool.id)
          continue
        }
        try {
          const result = await this.#syncPool(pool.id, analysis)
          if (result.unchanged || result.unreachable || result.otherXo) {
            continue
          }
          this.#recordSync(pool.id, {
            ok: result.ok,
            error: result.error,
            state: result.state,
            revision: this.#global.revision,
            retryAt: result.ok ? undefined : Date.now() + SYNC_RETRY_MS,
          })
          log.info('pool synced with the global configuration', { pool: pool.id, state: result.state, ok: result.ok })
        } catch (error) {
          this.#recordSync(pool.id, { ok: false, error: error.message, retryAt: Date.now() + SYNC_RETRY_MS })
          log.warn('sync', { pool: pool.id, error })
        }
      }
    } finally {
      this.#syncing = false
      if (this.#syncAgain) {
        this.#syncAgain = false
        this.#scheduleSync()
      }
    }
  }

  #getXapi(poolId) {
    // throws no such object for an unknown pool
    this.#xo.getObject(poolId, 'pool')
    return this.#withPool(this.#xo.getXapi(poolId), poolId)
  }

  async #callPlugin(xapi, hostRef, fn, args = {}) {
    let out
    try {
      out = await xapi.call('host.call_plugin', hostRef, PLUGIN, fn, args)
    } catch (error) {
      if (/UNKNOWN_XENAPI_PLUGIN|XENAPI_MISSING_PLUGIN/.test(error.code ?? error.message)) {
        const host = xapi.getObjectByRef(hostRef, undefined)?.name_label ?? hostRef
        throw new Error(`the vdf agent on ${host} doesn't provide ${fn} (agent missing or older than this XO)`)
      }
      throw error
    }
    return JSON.parse(out)
  }

  #onMaster(xapi, fn, args) {
    return this.#callPlugin(xapi, xapi.pool.master, fn, args)
  }

  // hosts that can answer a plugin call: the others are reported, not fatal
  async #onEachHost(xapi, fn, args) {
    const hosts = Object.values(xapi.objects.all).filter(object => object.$type === 'host')
    return Promise.all(
      hosts.map(async host => {
        const base = { host: host.uuid, hostName: host.name_label }
        if (!host.enabled || host.$metrics?.live === false) {
          return { ...base, error: 'host is not live' }
        }
        try {
          return { ...base, ...(await this.#callPlugin(xapi, host.$ref, fn, args)) }
        } catch (error) {
          log.warn(fn, { host: host.uuid, error })
          return { ...base, error: error.message }
        }
      })
    )
  }

  // Who may do what: XO administrators everything; other users, on a pool,
  // the firewall actions XO core gives them there (hasFirewallRight, the
  // decision the vdf: tag guard makes too): the RBAC `firewall` privileges
  // on the pool, or the legacy ACLs, view for read and administrate for
  // every action. The global configuration is for XO administrators only:
  // it applies to pools a user may not even see.
  //
  // The REST API's acl middleware can't decide this: it doesn't look at
  // legacy ACLs, and a route declaring it refuses every non-administrator
  // where the RBAC feature isn't licensed. Each pool route asks here.
  #checker(user) {
    if (isAdmin(user)) {
      return () => true
    }
    // xo-server allows its own work, done without a user: a request always has one
    if (user?.id === undefined) {
      return () => false
    }
    // Never retain this checker across requests. Older XO cores check
    // each action independently.
    return (
      this.#xo.createFirewallRightChecker?.(user) ??
      ((poolId, action) => this.#xo.hasFirewallRight(user, poolId, action))
    )
  }

  // what the current user may do with the pool's firewall, per action
  async #rightsOnPool(can, poolId) {
    return Object.fromEntries(
      await Promise.all(FIREWALL_ACTIONS.map(async action => [action, await can(poolId, action)]))
    )
  }

  // a pool route open to users who may do `action` with the pool's firewall
  #poolRoute({ action = 'read', callback, ...route }) {
    return {
      ...route,
      scope: 'acl',
      callback: async context => {
        const { req, res, restApi } = context
        // throws no such object for an unknown pool
        this.#xo.getObject(req.params.id, 'pool')
        const can = this.#checker(restApi.getCurrentUser({ throwUnauthenticated: false }))
        if (!(await can(req.params.id, action))) {
          return forbidden(
            res,
            `this needs the firewall ${action} privilege on the pool, or the ${legacyPermissionFor(action)} permission on it`
          )
        }
        return callback(context, can)
      },
    }
  }

  // The REST middleware checks vm.read. The pool in the URL is what the
  // operator saw. Never follow a VM into another pool, even for an admin.
  async #setQuarantine({ req, res, restApi, createAction }) {
    const poolId = req.params.id
    const { vm: id, quarantined } = req.body
    const user = restApi.getCurrentUser()
    const vm = this.#xo.getObject(id, 'VM')
    const conflict = () => {
      res.status(409)
      return { error: 'the VM changed pools or was replaced, refresh the VM before retrying' }
    }
    if (vm.id !== id || vm.$pool !== poolId) {
      return conflict()
    }

    // An immediate retry can precede XO's cache update. Read the tags in
    // XAPI so that only a real change leaves a note for the event watcher.
    const xapi = this.#getXapi(poolId)
    const ref = vm._xapiRef
    const tags = await xapi.call('VM.get_tags', ref)
    const change = quarantined ? { added: [QUARANTINE_TAG] } : { removed: [QUARANTINE_TAG] }
    // The core guard checks the direction even on a no-op, and records the
    // actor for the existing reserved tag log and external lift alerts.
    const cancelNote = await this.#xo.checkTagsChange(user, { id, type: 'VM', $pool: poolId, tags }, change)
    try {
      const current = this.#xo.getObject(vm.id, 'VM')
      if (current.$pool !== poolId || current._xapiRef !== ref) {
        cancelNote?.()
        return conflict()
      }
      const result = { vm: vm.id, quarantined, changed: tags.includes(QUARANTINE_TAG) !== quarantined }
      if (!result.changed) {
        return result
      }

      return await createAction(
        () =>
          this.#audited(user, { action: quarantined ? 'quarantine' : 'liftQuarantine', poolId, vmId: id }, async () => {
            if (quarantined) {
              await xapi.call('VM.add_tags', ref, QUARANTINE_TAG)
            } else {
              await xapi.call('VM.remove_tags', ref, QUARANTINE_TAG)
            }
            return result
          }),
        {
          sync: true,
          taskProperties: {
            name: quarantined ? 'quarantine VM' : 'lift VM quarantine',
            objectId: vm.id,
            objectType: 'VM',
          },
        }
      )
    } catch (error) {
      cancelNote?.()
      throw error
    }
  }

  // VDF LOCK (vdf#41): where XAPI refuses to lock a VIF (OPERATION_NOT_ALLOWED
  // while an SDN controller is registered), VDF enforces its allowed
  // addresses itself. They stay XAPI's (ipv4_allowed, ipv6_allowed, which
  // XAPI still lets set), and VIF.other_config['vdf:locking'] = 'locked'
  // turns VDF's enforcement on; locking_mode is left alone. XO's VIF edit
  // locks as soon as it sets the lists, so this is a path of its own. These
  // are the plugin's only VIF writes.

  // The legacy permissions used by the plugin are independent of PATCH
  // /vifs/{id} and the pool's firewall permissions.
  #canOperateVif(user, vif) {
    return (
      isAdmin(user) ||
      (user?.id !== undefined &&
        vif.$network !== undefined &&
        this.#xo.hasPermissions(user.id, [
          [vif.id, 'operate'],
          [vif.$network, 'operate'],
        ]))
    )
  }

  // Read only. Check selectors against complete XO objects, as the REST
  // middleware does, including the read privilege before returning a row.
  async #lockingRights(user, ids) {
    const userPrivileges = isAdmin(user) ? [] : await this.#xo.getAclV2UserPrivileges(user.id)
    const vifs = []
    for (const id of new Set(ids)) {
      let vif
      try {
        vif = this.#xo.getObject(id, 'VIF')
      } catch {
        continue
      }
      const can = action => hasPrivilegeOn({ user, userPrivileges, objects: vif, resource: 'vif', action })
      if (vif.id === id && can('read')) {
        vifs.push({
          id,
          poolId: vif.$pool,
          networkId: vif.$network,
          vmId: vif.$VM,
          mode: vif.lockingMode,
          requested: vif.other_config?.[VDF_LOCKING_KEY] === 'locked',
          ipv4: can('update:allowedIpv4Addresses'),
          ipv6: can('update:allowedIpv6Addresses'),
          lockingMode: can('update:lockingMode'),
          vdf: await this.#canOperateVif(user, vif),
        })
      }
    }
    return { vifs }
  }

  #vifRoute({ callback, ...route }) {
    return {
      ...route,
      scope: 'acl',
      callback: async context => {
        const { req, res, restApi } = context
        const vif = this.#xo.getObject(req.params.id, 'VIF')
        const networkId = vif.$network
        if (!(await this.#canOperateVif(restApi.getCurrentUser({ throwUnauthenticated: false }), vif))) {
          return forbidden(res, 'this needs the operate permission on the interface and its network')
        }
        // An old client need not send the network. Still check the network
        // authorized above against XAPI, even if an event has not arrived.
        const { expectedNetworkId = networkId } = req.body ?? {}
        const xapi = this.#getXapi(vif.$pool)
        const record = await this.#vifRecord(xapi, vif)
        const current = this.#xo.getObject(req.params.id, 'VIF')
        const network = this.#networkOf(current)
        if (
          current.id !== req.params.id ||
          networkId !== expectedNetworkId ||
          current.$network !== networkId ||
          current.$pool !== vif.$pool ||
          current._xapiRef !== vif._xapiRef ||
          current.$VM !== vif.$VM ||
          record.uuid !== vif.id ||
          network === undefined ||
          network.id !== networkId ||
          network.$pool !== vif.$pool ||
          !network._xapiRef ||
          record.network !== network._xapiRef
        ) {
          res.status(409)
          return { error: 'The interface or its network changed. Reload the interface before retrying.' }
        }
        return callback({ ...context, vif: current, xapi, record, network })
      },
    }
  }

  // Why VDF can't lock a VM's interfaces, or undefined: the agent of the
  // host it runs on must support VDF locks and be running; a halted VM may
  // start on any host, so every host with a running agent must, one at least.
  #vdfLockUnavailable(vm, now = Date.now()) {
    const running = vm?.power_state === 'Running'
    const hosts = running
      ? [this.#hostOf(vm.$container)].filter(host => host !== undefined)
      : Object.values(this.#xo.getObjects({ filter: { type: 'host' } })).filter(host => host.$pool === vm?.$pool)
    const statuses = hosts.map(host => ({ host, status: hostStatus(host.otherConfig) }))
    const current = statuses.filter(
      ({ host, status }) =>
        host.power_state === 'Running' &&
        typeof status?.heartbeatSec === 'number' &&
        status.heartbeatSec > 0 &&
        isFresh(status, now)
    )
    const name = ({ host }) => host.name_label ?? host.id
    if (current.length === 0 || (running && current.length < statuses.length)) {
      const stopped =
        running && isStopping(statuses[0]?.status) ? ` (it stopped at ${statuses[0].status.stopping})` : ''
      return running
        ? `the vdf agent of ${hosts[0]?.name_label ?? 'its host'} isn't running${stopped}: it can't enforce a VDF lock`
        : 'no host of the pool has a running vdf agent to enforce a VDF lock'
    }
    const older = current.filter(({ status }) => !supportsVdfLock(status))
    if (older.length > 0) {
      return `the vdf agent of ${older.map(name).join(', ')} doesn't support VDF locks (older than this XO)`
    }
  }

  // This pilot uses PV ports on a physical VLAN. Its enrollment rules
  // differ from the private network check. Never treat missing hosts as a pass.
  async #dataAdmission(poolId, networkId, res, request) {
    const reject = (status, error) => {
      res.status(status)
      return { error }
    }
    const xapi = this.#getXapi(poolId)
    const network = this.#xo.getObject(networkId, 'network')
    if (network.$pool !== poolId || xapi.pool?.uuid !== poolId || network.id !== networkId) {
      return reject(409, 'Reload the network and pool.')
    }
    const inventory = async () => {
      const current = this.#xo.getObject(networkId, 'network')
      if (
        current.$pool !== poolId ||
        current._xapiRef !== network._xapiRef ||
        this.#getXapi(poolId) !== xapi ||
        xapi.pool?.uuid !== poolId ||
        (await xapi.call('network.get_record', network._xapiRef))?.uuid !== networkId
      ) {
        throw new Error('network changed')
      }
      const records = await xapi.call('host.get_all_records')
      const hosts = Object.entries(records)
        .map(([ref, host]) => {
          if (!/^OpaqueRef:\S+$/.test(ref) || ref === 'OpaqueRef:NULL' || typeof host.uuid !== 'string' || !host.uuid) {
            throw new Error('incomplete host inventory')
          }
          return { ref, id: host.uuid, name: String(host.name_label ?? host.uuid), enabled: host.enabled === true }
        })
        .sort((a, b) => a.id.localeCompare(b.id))
      if (hosts.length === 0 || new Set(hosts.map(host => host.id)).size !== hosts.length) {
        throw new Error('inconsistent hosts')
      }
      return hosts
    }
    const read = async host => {
      const row = { id: host.id, name: host.name, state: 'unavailable' }
      if (!host.enabled) return row
      try {
        const d = await this.#callPlugin(xapi, host.ref, 'data_check', { network: networkId })
        if (
          d.network !== networkId ||
          typeof d.digest !== 'string' ||
          !/^[0-9a-f]{64}$/.test(d.digest) ||
          !Number.isSafeInteger(d.guests) ||
          d.guests < 0 ||
          !Number.isInteger(d.vlan) ||
          d.vlan < 1 ||
          d.vlan > 4094 ||
          !['shared', 'staged', 'helper', 'enrolled', 'link', 'matches', 'busy', 'loaded'].every(
            key => typeof d[key] === 'boolean'
          )
        )
          return row
        const state = !d.enrolled
          ? d.helper || d.staged || d.loaded
            ? 'reload'
            : 'idle'
          : !d.matches
            ? 'drift'
            : !d.staged
              ? d.helper
                ? 'retiring'
                : 'cleanup'
              : !d.link
                ? 'link'
                : !d.helper || !d.loaded
                  ? 'reload'
                  : 'configured'
        return { ...row, state, digest: d.digest, vlan: d.vlan, guests: d.guests, shared: d.shared, busy: d.busy }
      } catch {
        return row
      }
    }
    try {
      const hosts = await inventory()
      const stable = async () => JSON.stringify(await inventory()) === JSON.stringify(hosts)
      const rows = []
      for (const host of hosts) rows.push(await read(host))
      if (!(await stable())) return reject(409, 'Host membership changed.')
      const first = rows[0]
      const consistent =
        first.digest !== undefined &&
        rows.every(
          h =>
            h.digest === first.digest && h.guests === first.guests && h.vlan === first.vlan && h.shared === first.shared
        )
      const idle = consistent && rows.every(h => !h.busy)
      const canStage =
        idle &&
        first.shared &&
        first.guests > 0 &&
        rows.every(h => ['idle', 'reload', 'configured'].includes(h.state)) &&
        rows.some(h => h.state === 'idle')
      const canRemove =
        idle &&
        first.shared &&
        rows.some(h => !['idle', 'drift'].includes(h.state)) &&
        rows.every(h => h.state !== 'drift')
      if (request === undefined) return { poolId, networkId, hosts: rows, consistent, canStage, canRemove }
      const { operation, digest, members } = request
      if (
        !(operation === 'stage-shared' ? canStage : operation === 'unstage' && canRemove) ||
        digest !== first.digest ||
        members !== JSON.stringify(rows.map(h => [h.id, h.state]))
      ) {
        return reject(409, 'Run the check again before changing enrollment.')
      }
      for (const [index, host] of hosts.entries()) {
        if (operation === 'stage-shared' ? rows[index].state !== 'idle' : rows[index].state === 'idle') continue
        if (!(await stable())) return reject(409, 'Host membership changed. Recheck all hosts.')
        const fresh = await read(host)
        if (fresh.busy || fresh.digest !== digest || fresh.state !== rows[index].state)
          return reject(409, 'Host state changed. Recheck all hosts.')
        await this.#callPlugin(xapi, host.ref, 'data_prepare', { network: networkId, operation, digest })
      }
      return { recheck: true }
    } catch {
      return reject(503, 'Incomplete inventory or interrupted operation. Recheck all hosts before restarting services.')
    }
  }

  // vdf#142. Use a single pool-wide VIF snapshot (including detached
  // interfaces), bounded by two reads of the network. Neither XO's event
  // cache nor the VIFs visible to a delegated user can prove completeness.
  async #strictAdmission(poolId, networkId, res) {
    const unavailable = () => {
      res.status(503)
      return { error: 'Could not read the complete network and VIF inventory from XAPI.' }
    }
    const changed = () => {
      res.status(409)
      return { error: 'The pool, network or VIF membership is inconsistent or changed. Reload the network.' }
    }
    const validRef = ref => typeof ref === 'string' && /^OpaqueRef:\S+$/.test(ref) && ref !== 'OpaqueRef:NULL'
    try {
      const network = this.#xo.getObject(networkId, 'network')
      if (network.$pool !== poolId || network.id !== networkId) {
        return changed()
      }
      const ref = network._xapiRef
      const xapi = this.#getXapi(poolId)
      if (!validRef(ref) || !xapi?.pool?.uuid) {
        return unavailable()
      }
      if (xapi.pool.uuid !== poolId) {
        return changed()
      }
      const before = await xapi.call('network.get_record', ref)
      if (!before?.uuid || !Array.isArray(before.VIFs)) {
        return unavailable()
      }
      if (before.uuid !== networkId) {
        return changed()
      }
      // Describe static prerequisites only. An XAPI placement hint neither
      // extends L2 nor satisfies the HA planner's physical network checks.
      const topology = record => ({
        pifs: Array.isArray(record.PIFs) ? new Set(record.PIFs) : undefined,
        strict: record.other_config?.['vdf:strict'],
        shared: record.other_config?.assume_network_is_shared,
        managed: record.managed,
        unprotected: Array.isArray(record.tags) ? record.tags.includes(UNPROTECTED_TAG) : undefined,
      })
      const networkFacts = topology(before)
      const members = new Set(before.VIFs)
      if (members.size !== before.VIFs.length || !before.VIFs.every(validRef)) {
        return unavailable()
      }
      const records = await xapi.call('VIF.get_all_records')
      const after = await xapi.call('network.get_record', ref)
      if (
        !after?.uuid ||
        !Array.isArray(after.VIFs) ||
        records == null ||
        typeof records !== 'object' ||
        Array.isArray(records)
      ) {
        return unavailable()
      }
      const current = this.#xo.getObject(networkId, 'network')
      if (
        current.$pool !== poolId ||
        current._xapiRef !== ref ||
        this.#getXapi(poolId) !== xapi ||
        xapi.pool.uuid !== poolId ||
        after.uuid !== networkId ||
        after.default_locking_mode !== before.default_locking_mode ||
        !isDeepStrictEqual(networkFacts, topology(after)) ||
        after.VIFs.length !== members.size ||
        !isDeepStrictEqual(new Set(after.VIFs), members)
      ) {
        return changed()
      }

      let inherited = 0
      let migrationBlockers = 0
      let excluded = 0
      const blockers = []
      const ids = new Set()
      for (const [vifRef, vif] of Object.entries(records)) {
        if (!validRef(vifRef) || !validRef(vif?.network)) {
          return unavailable()
        }
        if (members.has(vifRef) !== (vif.network === ref)) {
          return changed()
        }
        if (vif.network !== ref) {
          continue
        }
        const { uuid: id, locking_mode: mode } = vif
        if (typeof id !== 'string' || id.trim() === '' || ids.has(id)) {
          return unavailable()
        }
        ids.add(id)
        if (
          mode !== 'network_default' ||
          !Array.isArray(vif.trunks) ||
          vif.trunks.length !== 0 ||
          vif.other_config == null ||
          typeof vif.other_config !== 'object' ||
          Array.isArray(vif.other_config) ||
          vif.other_config[VDF_LOCKING_KEY] === 'locked'
        ) {
          migrationBlockers++
        }
        if (mode === 'network_default') {
          inherited++
        } else if (mode === 'disabled') {
          excluded++
        } else {
          blockers.push({ id, mode: mode === 'locked' || mode === 'unlocked' ? mode : 'unknown' })
        }
      }
      if (ids.size !== members.size) {
        return unavailable()
      }
      blockers.sort((a, b) => a.id.localeCompare(b.id))
      const { pifs, strict, shared, managed, unprotected } = networkFacts
      let topologyStatus = 'unknown'
      if (pifs?.size > 0) {
        topologyStatus = 'uplink'
      } else if (
        pifs !== undefined &&
        unprotected !== undefined &&
        typeof managed === 'boolean' &&
        before.default_locking_mode != null &&
        before.other_config != null
      ) {
        if (strict !== 'true' || unprotected || before.default_locking_mode !== 'disabled') {
          topologyStatus = 'configuration'
        } else {
          topologyStatus = managed && shared !== 'true' ? 'local' : 'private'
        }
      }
      return {
        poolId,
        networkId,
        eligible: blockers.length === 0,
        total: ids.size,
        inherited,
        excluded,
        blockers,
        migration: { topology: topologyStatus, blockedVifs: migrationBlockers },
      }
    } catch {
      return unavailable()
    }
  }

  // the VIF as XAPI has it now: XO's object follows XAPI's events, after
  // writes return, so another lock or unlock may have landed meanwhile
  async #vifRecord(xapi, vif) {
    return xapi.call('VIF.get_record', vif._xapiRef)
  }

  // what the route answers: the VIF as XAPI has it after the writes, and
  // for a VDF lock whether the agent of the VM's host enforces these
  // addresses yet (just locked: not until its next round lists them)
  async #vifLocking(xapi, vif) {
    const record = await this.#vifRecord(xapi, vif)
    const locking =
      record.locking_mode === 'locked'
        ? 'xapi'
        : record.other_config?.[VDF_LOCKING_KEY] === 'locked'
          ? 'vdf'
          : 'unlocked'
    let vm
    try {
      vm = this.#xo.getObject(vif.$VM, 'VM')
    } catch {}
    return {
      vif: vif.id,
      locking,
      ipv4: record.ipv4_allowed,
      ipv6: record.ipv6_allowed,
      ...(locking === 'vdf'
        ? {
            enforced:
              vm?.power_state === 'Running' && isVdfLocked({ ...record, uuid: vif.id }, this.#enforcementOf()(vm)),
          }
        : {}),
    }
  }

  async #vdfLock({ vif, xapi, record, network, req, res }) {
    const refuse = (status, error) => {
      res.status(status)
      return { error }
    }
    // everything checked before the first write
    const addresses = lockAddresses(req.body)
    if (addresses.error !== undefined) {
      return refuse(422, addresses.error)
    }
    const { ipv4, ipv6 } = addresses
    let vm
    try {
      vm = this.#xo.getObject(vif.$VM, 'VM')
    } catch {}
    const unavailable = this.#vdfLockUnavailable(vm)
    if (unavailable !== undefined) {
      return refuse(409, unavailable)
    }
    if (
      record.locking_mode === 'disabled' ||
      (record.locking_mode === 'network_default' && network?.defaultIsLocked === true)
    ) {
      return refuse(409, 'this interface is disabled: it sends nothing')
    }
    if (record.locking_mode === 'locked') {
      return refuse(409, 'this interface is locked by XAPI already: relock it with XAPI')
    }

    const previous = { ipv4: record.ipv4_allowed ?? [], ipv6: record.ipv6_allowed ?? [] }
    const ref = vif._xapiRef
    // what was written, undone if a later step fails: the VIF is left as it
    // was, its lists never half changed
    const undo = []
    const rollBack = async () => {
      for (const step of undo.reverse()) {
        await step().catch(error => log.warn('rolling back a VDF lock', { vif: vif.id, error }))
      }
    }
    try {
      // the addresses first: with the key first, the agent would enforce
      // the previous ones meanwhile. A list XAPI already has isn't set
      // again: each setter re-runs setup-vif-rules, which deletes and
      // re-adds the VIF's port (a cut), and a call that changes nothing
      // brings no event the agent's guard could explain the re-add by
      if (!sameAddresses(previous.ipv4, ipv4)) {
        await xapi.call('VIF.set_ipv4_allowed', ref, ipv4)
        undo.push(() => xapi.call('VIF.set_ipv4_allowed', ref, previous.ipv4))
      }
      if (!sameAddresses(previous.ipv6, ipv6)) {
        await xapi.call('VIF.set_ipv6_allowed', ref, ipv6)
        undo.push(() => xapi.call('VIF.set_ipv6_allowed', ref, previous.ipv6))
      }
      // set before (a relock, or another lock meanwhile): kept on a failure
      if (await this.#addLockKey(xapi, ref)) {
        undo.push(() => xapi.call('VIF.remove_from_other_config', ref, VDF_LOCKING_KEY))
      }
      // XO's IP pools follow the allowed addresses, as with XO's VIF edit,
      // once XAPI took them (a resource set's quota may refuse: undone)
      const before = [...previous.ipv4, ...previous.ipv6]
      const after = [...ipv4, ...ipv6]
      await this.#xo.allocIpAddresses?.(
        vif.id,
        after.filter(ip => !before.includes(ip)),
        before.filter(ip => !after.includes(ip))
      )
    } catch (error) {
      await rollBack()
      throw error
    }
    return this.#vifLocking(xapi, vif)
  }

  // the vdf:locking key set to locked, whatever another writer did
  // meanwhile: true when this call added it
  async #addLockKey(xapi, ref) {
    try {
      await xapi.call('VIF.add_to_other_config', ref, VDF_LOCKING_KEY, 'locked')
      return true
    } catch (error) {
      if (!/MAP_DUPLICATE_KEY/.test(error.code ?? error.message)) {
        throw error
      }
    }
    // already there: with another value, replaced
    const record = await this.#vifRecord(xapi, { _xapiRef: ref })
    if (record.other_config?.[VDF_LOCKING_KEY] === 'locked') {
      return false
    }
    await xapi.call('VIF.remove_from_other_config', ref, VDF_LOCKING_KEY)
    await xapi.call('VIF.add_to_other_config', ref, VDF_LOCKING_KEY, 'locked')
    return true
  }

  // The key removed first (removing a missing key is no error, so whatever
  // XO's object says), then the allowed addresses with `clear`: the agent
  // never enforces an empty list. A VIF XAPI locks keeps its addresses: it
  // would be cut off.
  async #vdfUnlock({ vif, xapi, record, req, res }) {
    const { clear = false } = req.body ?? {}
    const ref = vif._xapiRef
    if (clear && record.locking_mode === 'locked') {
      res.status(409)
      return { error: 'this interface is locked by XAPI: its allowed addresses are what it may send from' }
    }
    await xapi.call('VIF.remove_from_other_config', ref, VDF_LOCKING_KEY)
    if (clear) {
      // only a list that isn't empty already (setup-vif-rules, as above)
      if ((record.ipv4_allowed ?? []).length > 0) {
        await xapi.call('VIF.set_ipv4_allowed', ref, [])
      }
      if ((record.ipv6_allowed ?? []).length > 0) {
        await xapi.call('VIF.set_ipv6_allowed', ref, [])
      }
      const before = [...(record.ipv4_allowed ?? []), ...(record.ipv6_allowed ?? [])]
      // XAPI holds no address any more: XO's IP pools can't be wrong for long
      if (before.length > 0) {
        await this.#xo
          .allocIpAddresses?.(vif.id, [], before)
          ?.catch(error => log.warn('releasing the addresses of a VDF unlock', { vif: vif.id, error }))
      }
    }
    return this.#vifLocking(xapi, vif)
  }

  // Saving a shared draft changes only this XO's plugin store. Serialize
  // compare-and-swap per scope without running the publication watcher.
  #draftRoutes(global) {
    const prefix = global ? '/global' : '/pools/{id}'
    const route = (path, description, body, run) => {
      const config = {
        endpoint: prefix + path,
        method: body ? 'post' : 'get',
        description,
        tags: ['vdf'],
        ...(global ? {} : { params: PARAMS_ID }),
        ...(body ? { body, middlewares: [{ name: 'json', options: { limit: '8mb' } }] } : {}),
        responses: [{ status: 200, description: 'Shared draft or null' }],
        callback: async ({ req, res, restApi }, can) => {
          const user = restApi.getCurrentUser({ throwUnauthenticated: false })
          if (global ? !isAdmin(user) : !(await can(req.params.id, 'read')))
            return forbidden(res, 'Shared drafts require read and publish access')
          const key = global ? 'draft:global' : 'draft:pool:' + req.params.id
          res.setHeader?.('Cache-Control', 'private, no-store')
          return this.#enqueue(key, async () => {
            const draft = await this.#get(key, null)
            if (body && req.body.expectedVersion !== (draft?.version ?? '')) {
              res.status(409)
              return { error: 'Shared draft changed. Reload before saving.' }
            }
            return run({ key, draft, user, req, res })
          })
        },
      }
      return global ? config : this.#poolRoute({ ...config, action: 'publish' })
    }
    const version = { expectedVersion: { type: 'string', description: 'Last version seen, or empty for creation' } }
    return [
      route('/draft', 'Read the shared firewall draft', undefined, ({ draft }) => ({ draft })),
      route(
        '/actions/save_draft',
        'Save a draft without publishing',
        { ...version, snapshot: { type: 'string' } },
        async ({ key, user, req, res }) => {
          const draft = draftSnapshot(req.body.snapshot, global, userLabel(user))
          if (!draft) {
            res.status(400)
            return { error: 'Invalid draft or missing base document' }
          }
          await this.#store.put(key, draft)
          return { draft }
        }
      ),
      route('/actions/delete_draft', 'Remove this version of the shared draft', version, async ({ key, draft }) => {
        if (draft) await this.#store.del(key)
        return { draft: null }
      }),
    ]
  }

  #routes() {
    return [
      ...this.#draftRoutes(true),
      ...this.#draftRoutes(false),
      {
        endpoint: '/info',
        method: 'get',
        description:
          'Answers while the plugin is loaded: XO 6 shows the firewall interface only then (tech preview, opt-in).',
        tags: ['vdf'],
        responses: [{ status: 200, description: 'The plugin is loaded' }],
        scope: 'acl',
        callback: async ({ restApi, res }) => {
          res.setHeader?.('Cache-Control', 'private, no-store')
          const agentAlerts = await this.#agentAlerts(restApi.getCurrentUser({ throwUnauthenticated: false }))
          return {
            techPreview: true,
            supportsSetQuarantine: true,
            supportsSharedDrafts: true,
            ...(agentAlerts.length ? { agentAlerts } : {}),
          }
        },
      },
      {
        endpoint: '/global',
        method: 'get',
        description:
          "The XO-wide configuration (groups and policies written into every pool in scope), each pool's sync state and the members of the global groups across pools.",
        tags: ['vdf'],
        responses: [{ status: 200, description: 'Global configuration and status' }],
        // other users see the configuration, and the pools they may view
        scope: 'acl',
        callback: ({ restApi }) => this.#globalStatus(restApi.getCurrentUser({ throwUnauthenticated: false })),
      },
      {
        endpoint: '/unenforced',
        method: 'get',
        description:
          "Per pool with VDF the user may read the firewall of, the running hosts without a working agent while VMs the firewall protects run there: state missing (no agent: nothing is filtered there), stopped or stale (not reporting: the flows it installed stay, a policy published since or a VM started or arrived there since isn't enforced). An agent that rejected the published policy keeps enforcing its last valid one: not listed. Each host with its state, the reason in words, since (its last report) and those VMs.",
        tags: ['vdf'],
        responses: [{ status: 200, description: "Hosts that can't enforce, with the protected VMs they run" }],
        scope: 'acl',
        callback: ({ restApi }) => this.#unenforced(restApi.getCurrentUser({ throwUnauthenticated: false })),
      },
      {
        endpoint: '/global/actions/check',
        method: 'post',
        description:
          "Validate a global configuration: every pool in scope checks its resulting document with its master's vdf-agent. Nothing is written.",
        tags: ['vdf'],
        body: BODY_GLOBAL,
        middlewares: [{ name: 'json', options: { limit: '8mb' } }],
        responses: [{ status: 200, description: 'Per-pool validation results' }],
        callback: async ({ req }) => {
          const { texts, ...result } = await this.#checkGlobal(req.body.policy, req.body.scope, req.body.forcePools)
          return result
        },
      },
      {
        endpoint: '/global/actions/publish',
        method: 'post',
        description:
          'Validate a global configuration on every pool in scope and, if all reachable pools accept it, publish it to each of them. Pools XO cannot reach catch up when it reaches them again.',
        tags: ['vdf'],
        body: BODY_GLOBAL,
        middlewares: [{ name: 'json', options: { limit: '8mb' } }],
        responses: [{ status: 200, description: 'Per-pool publish results' }],
        callback: ({ req, restApi, createAction }) => {
          const user = restApi.getCurrentUser({ throwUnauthenticated: false })
          return createAction(
            () =>
              this.#audited(user, { action: 'publishGlobal', forceCount: req.body.forcePools?.length ?? 0 }, () =>
                this.#publishGlobal(req.body, user)
              ),
            {
              sync: true,
              taskProperties: { name: 'publish global firewall configuration' },
            }
          )
        },
      },
      {
        endpoint: '/global/history',
        method: 'get',
        description:
          'The last published global configurations, oldest first, without their content: id, revision, publishedAt, publishedBy, summary.',
        tags: ['vdf'],
        responses: [{ status: 200, description: 'Publish history' }],
        callback: async () => ({
          entries: listEntries(await this.#history(GLOBAL_SCOPE), ({ document, scope }) => ({ ...document, scope })),
        }),
      },
      {
        endpoint: '/global/history/{entry}',
        method: 'get',
        description: 'One published global configuration (document and scope), and the one before it (`previous`).',
        tags: ['vdf'],
        params: PARAMS_GLOBAL_ENTRY,
        responses: [
          { status: 200, description: 'Published version' },
          { status: 404, description: 'No such version' },
        ],
        callback: ({ req, res }) => this.#historyEntry(GLOBAL_SCOPE, req.params.entry, res),
      },
      {
        endpoint: '/pools/{id}/actions/take_over_global',
        method: 'post',
        description:
          "Make this XO the one whose global configuration the pool holds, in place of another XO's (which then leaves the pool alone). Refused (conflict: true) if the pool's owner isn't expectedOwner any more, or (dropsGlobal: true) if this XO would write the pool without the global part it holds, unless dropGlobal. The pool syncs within seconds.",
        tags: ['vdf'],
        params: PARAMS_ID,
        body: {
          expectedOwner: {
            type: 'string',
            description: "id of the owner the user saw ('' for none), as GET /global reports it (ownerId)",
          },
          dropGlobal: {
            type: 'boolean',
            description:
              "take it over even if this XO would then write the pool without the global part it holds (no global configuration here, or the pool out of its scope): that part's rules removed from the pool",
          },
        },
        middlewares: [{ name: 'json' }],
        responses: [
          { status: 200, description: 'The previous owner, if any' },
          {
            status: 409,
            description:
              'The owner changed since the user looked, or (dropsGlobal: true) taking it over would remove the global part the pool holds',
          },
        ],
        callback: async ({ req, res }) => {
          const result = await this.#takeOver(req.params.id, req.body.expectedOwner, {
            dropGlobal: req.body.dropGlobal === true,
          })
          if (result.conflict) {
            res.status(409)
          }
          return result
        },
      },
      {
        endpoint: '/global/actions/take_over_replaced',
        method: 'post',
        description:
          "Take over every pool holding the global configuration of the XO this one replaces (its configuration was imported here, GET /global: replaces), one take_over_global per pool with that XO as the expected owner. Refused (409) if this XO doesn't replace `replaces` any more.",
        tags: ['vdf'],
        body: {
          replaces: { type: 'string', description: 'id of the replaced XO the user saw (GET /global: replaces.id)' },
        },
        middlewares: [{ name: 'json' }],
        responses: [
          { status: 200, description: 'Per-pool results' },
          { status: 409, description: 'This XO replaces another XO, or none, now' },
        ],
        callback: async ({ req, res }) => {
          const replaced = this.#replaces
          if (replaced === undefined || replaced.id !== req.body.replaces) {
            res.status(409)
            return {
              conflict: true,
              replaces: replaced ?? null,
              error: `this XO replaces ${replaced?.name ?? 'no other XO'} now: look again before taking its pools over`,
            }
          }
          const owned = this.#pools().filter(pool => {
            const xapi = this.#connectedXapi(pool.id)
            return xapi !== undefined && poolOwner(xapi.pool?.other_config)?.id === replaced.id
          })
          const pools = await Promise.all(
            owned.map(async pool => {
              const base = { id: pool.id, name: pool.name_label }
              try {
                const result = await this.#takeOver(pool.id, replaced.id)
                return { ...base, ...result, ok: result.conflict !== true }
              } catch (error) {
                return { ...base, ok: false, error: error.message }
              }
            })
          )
          return { pools }
        },
      },
      this.#lifecycleRoute('disable'),
      this.#lifecycleRoute('restore'),
      this.#poolRoute({
        endpoint: '/pools/{id}/policy',
        method: 'get',
        description:
          "The policy document the pool enforces (the newest pool key whose base still matches) and its id, and what the user may do with the pool's firewall (rights: per action of the RBAC firewall resource; canEdit: publish).",
        tags: ['vdf'],
        params: PARAMS_ID,
        responses: [{ status: 200, description: 'Published policy' }],
        callback: async ({ req, restApi }, can) => {
          const xapi = this.#getXapi(req.params.id)
          // The disable or restore response can precede its XAPI event.
          const config = this.#isDisabled(req.params.id, xapi) ? await readConfig(xapi) : xapi.pool.other_config
          // The write and its verification may both have lost their replies.
          // Once XAPI confirms no marker is present, release that pending exclusion.
          if (config[DISABLED_KEY] === undefined && !this.#pendingWrites.has(req.params.id)) {
            this.#pendingDisable.delete(req.params.id)
          }
          const policy = publishedPolicy(config)
          const global = this.#global
          const owner = this.#otherOwner(xapi)
          const rights = await this.#rightsOnPool(can, req.params.id)
          const disabled =
            config[DISABLED_KEY] === undefined
              ? null
              : disabledStatus(config, await this.#history(req.params.id), this.#instance.id, policy.docId)
          return {
            ...policy,
            publicationId: publicationId(config, policy.text),
            disabled,
            canManageLifecycle: isAdmin(restApi.getCurrentUser({ throwUnauthenticated: false })),
            // the last change made outside this XO (vdf#32)
            outside: (await this.#outsideOf(req.params.id, policy.docId)) ?? null,
            // VMs whose quarantine was lifted outside XO, not resolved since (vdf#141)
            quarantineLifted: await this.#liftedQuarantines(req.params.id),
            // what the user may do with the pool's firewall, per action of
            // the RBAC `firewall` resource (vdf#141)
            rights,
            // may publish its policies
            canEdit: rights.publish && disabled === null,
            global: {
              revision: global?.revision ?? 0,
              inScope: disabled === null && inScope(global?.scope, req.params.id),
              // the global part is another XO's
              owner: owner?.name,
            },
          }
        },
      }),
      this.#poolRoute({
        endpoint: '/pools/{id}/actions/check_policy',
        action: 'publish',
        method: 'post',
        description: "Validate a policy document with the pool master's vdf-agent, without publishing it.",
        tags: ['vdf'],
        params: PARAMS_ID,
        body: {
          ...BODY_POLICY,
          probe: { type: 'object', optional: true, fields: BODY_TRACE },
          simulate: {
            type: 'boolean',
            optional: true,
            description: 'Replay a bounded conntrack sample per host without publishing.',
          },
        },
        middlewares: [{ name: 'json', options: { limit: '8mb' } }],
        responses: [{ status: 200, description: 'Validation result (ok, error, warnings, version, keys, document)' }],
        callback: async ({ req, res }, can) => {
          const canRead = await can(req.params.id, 'read')
          if (req.body.simulate && !canRead) return forbidden(res, 'Simulation also requires firewall read access')
          const xapi = this.#getXapi(req.params.id)
          const { text, error } = this.#poolDocument(req.params.id, req.body.policy)
          if (error !== undefined) return { ok: false, error, warnings: [] }
          const base = publishedPolicy(xapi.pool.other_config).docId
          const checked = await this.#onMaster(xapi, 'check', { policy: text })
          const check =
            checked.ok && canRead
              ? this.#withPeerWarnings(checked, JSON.parse(text), () => this.#recordsForWarnings(req.params.id))
              : checked
          if (!req.body.simulate || !check.ok) return check
          const probe = req.body.probe === undefined ? undefined : simulationProbe(xapi, req.body.probe)
          const hosts = await this.#onEachHost(xapi, 'simulate', {
            policy: text,
            ...(probe === undefined ? {} : { probe: JSON.stringify(probe) }),
          })
          if (base !== publishedPolicy(xapi.pool.other_config).docId) return { ...check, hosts: [] }
          return {
            ...check,
            ...(probe === undefined
              ? {}
              : { directions: [...(probe.sourceVIF ? ['egress'] : []), ...(probe.destinationVIF ? ['ingress'] : [])] }),
            hosts: hosts.map(report =>
              report.error ||
              (report.base === base && report.candidate === check.document && typeof report.checked === 'number')
                ? report
                : { host: report.host, hostName: report.hostName, error: 'Published or candidate policy changed' }
            ),
          }
        },
      }),
      this.#poolRoute({
        endpoint: '/pools/{id}/actions/publish_policy',
        action: 'publish',
        method: 'post',
        description:
          "Validate and publish a policy document to the pool's keys, through the pool master's vdf-agent. Agents apply it within tens of milliseconds. With expectedDocId, refused (nothing written) if the pool's document changed since.",
        tags: ['vdf'],
        params: PARAMS_ID,
        body: BODY_PUBLISH,
        middlewares: [{ name: 'json', options: { limit: '8mb' } }],
        responses: [
          {
            status: 200,
            description:
              'Publish result (published, ok, error, warnings, keys, document); conflict: true if the pool changed since expectedDocId',
          },
        ],
        callback: async ({ req, restApi, createAction }, can) => {
          const user = restApi.getCurrentUser({ throwUnauthenticated: false })
          const canRead = await can(req.params.id, 'read')
          return createAction(
            () =>
              this.#audited(user, { action: 'publish', poolId: req.params.id, force: req.body.force === true }, () =>
                this.#publishPool(req.params.id, req.body, user, canRead)
              ),
            {
              sync: true,
              taskProperties: { name: 'publish firewall policy', objectId: req.params.id, objectType: 'pool' },
            }
          )
        },
      }),
      this.#poolRoute({
        endpoint: '/pools/{id}/history',
        method: 'get',
        description:
          'The last documents published to the pool through XO, oldest first, without their content: id, docId, previousDocId, publishedAt, publishedBy, summary. Beside them, tagChanges, oldest first: the last vdf: tags changed outside XO on its VMs and networks, and (kind: notInherited) the vdf: tags a new VM did not inherit because its creator may not add them.',
        tags: ['vdf'],
        params: PARAMS_ID,
        responses: [{ status: 200, description: 'Publish history' }],
        callback: async ({ req }) => ({
          entries: listEntries(await this.#history(req.params.id), entry => localPart(entry.document)),
          tagChanges: await this.#get(tagChangesKey(req.params.id), []),
        }),
      }),
      this.#poolRoute({
        endpoint: '/pools/{id}/actions/set_quarantine',
        method: 'post',
        description:
          'Set only the vdf:quarantine VM tag. Requires VM read access, firewall read and quarantine:add or quarantine:remove on the expected pool. The result reports the requested tag state, not agent enforcement.',
        tags: ['vdf'],
        params: PARAMS_ID,
        body: BODY_QUARANTINE,
        middlewares: [{ name: 'json' }, { name: 'acl', acls: { resource: 'vm', action: 'read', objectId: 'body.vm' } }],
        responses: [
          {
            status: 200,
            description: 'VM id, requested state and whether a tag was changed (vm, quarantined, changed)',
          },
          { status: 403, description: 'Insufficient VM or firewall permissions' },
          { status: 404, description: 'Unknown VM or pool' },
          { status: 409, description: 'The VM changed pools or was replaced' },
        ],
        callback: context => this.#enqueue(`vm:${context.req.body.vm}`, () => this.#setQuarantine(context)),
      }),
      this.#poolRoute({
        endpoint: '/pools/{id}/actions/acknowledge_quarantine_lifted',
        // as lifting the quarantine
        action: 'quarantine:remove',
        method: 'post',
        description:
          "Acknowledge the alert of a VM's quarantine lifted outside XO (an entry of the pool history's tagChanges): it leaves GET policy's quarantineLifted for good, and the entry records who acknowledged it and when (resolution, resolvedBy, resolvedAt). An alert already resolved is left as it is. Takes the firewall quarantine:remove privilege on the pool (or administrate).",
        tags: ['vdf'],
        params: PARAMS_ID,
        body: BODY_ACKNOWLEDGE,
        middlewares: [{ name: 'json' }],
        responses: [
          { status: 200, description: 'The entry' },
          { status: 404, description: 'No such quarantine lifted outside XO' },
        ],
        callback: async ({ req, res, restApi }) => {
          const user = restApi.getCurrentUser({ throwUnauthenticated: false })
          const entry = await this.#acknowledgeLift(req.params.id, req.body.entry, user)
          if (entry === undefined) {
            res.status(404)
            return { error: 'no such quarantine lifted outside XO' }
          }
          return entry
        },
      }),
      this.#poolRoute({
        endpoint: '/pools/{id}/history/{entry}',
        method: 'get',
        description: 'One published version of the pool document, and the version it replaced (`previous`, if kept).',
        tags: ['vdf'],
        params: PARAMS_ENTRY,
        responses: [
          { status: 200, description: 'Published version' },
          { status: 404, description: 'No such version' },
        ],
        callback: ({ req, res }) => this.#historyEntry(req.params.id, req.params.entry, res),
      }),
      this.#poolRoute({
        endpoint: '/pools/{id}/actions/trace',
        method: 'post',
        description:
          'Why is this blocked? Trace a packet between two VMs (uuid or IP; an IP of no VM is an external host) through the flows installed on the hosts involved, answered in policy terms.',
        tags: ['vdf'],
        params: PARAMS_ID,
        body: BODY_TRACE,
        middlewares: [{ name: 'json' }],
        responses: [{ status: 200, description: 'Trace result: verdict, deciding stage, hops' }],
        callback: ({ req }) => {
          const xapi = this.#getXapi(req.params.id)
          return trace(xapi, req.body, (hostRef, args) => this.#callPlugin(xapi, hostRef, 'trace', args))
        },
      }),
      ...['get', 'post'].map(method => ({
        endpoint: '/pools/{id}/networks/{network}/data_admission',
        method,
        tags: ['vdf'],
        description:
          method === 'get'
            ? 'Check experimental VLAN enrollment on every host.'
            : 'Prepare or withdraw shared VLAN enrollment on idle hosts. Does not restart services.',
        params: { ...PARAMS_ID, network: { type: 'string', description: 'Network UUID' } },
        ...(method === 'post'
          ? {
              body: { operation: { type: 'string' }, digest: { type: 'string' }, members: { type: 'string' } },
              middlewares: [{ name: 'json' }],
            }
          : {}),
        responses: [
          { status: 200, description: 'Host checks or recheck request' },
          { status: 403, description: 'Administrator required' },
          { status: 409, description: 'Recheck the pool' },
          { status: 503, description: 'Incomplete operation' },
        ],
        callback: ({ req, res, restApi }) => {
          res.setHeader('Cache-Control', 'no-store')
          if (!isAdmin(restApi.getCurrentUser({ throwUnauthenticated: false })))
            return forbidden(res, 'Only XO administrators can manage VLAN enrollment.')
          const { id, network } = req.params
          return method === 'get'
            ? this.#dataAdmission(id, network, res)
            : this.#enqueue('data:' + id, () => this.#dataAdmission(id, network, res, req.body ?? {}))
        },
      })),
      {
        endpoint: '/pools/{id}/networks/{network}/strict_admission',
        method: 'get',
        description:
          'Read XAPI to check the locking modes of all VIFs on this network, including detached ones. Does not enable strict admission or check agent readiness.',
        tags: ['vdf'],
        params: { ...PARAMS_ID, network: { type: 'string', description: 'Network UUID' } },
        responses: [
          { status: 200, description: 'VIF locking mode counts and blockers' },
          { status: 403, description: 'Requires an XO administrator' },
          { status: 409, description: 'Conflicting network inventory' },
          { status: 503, description: 'Incomplete or unavailable XAPI inventory' },
        ],
        callback: ({ req, res, restApi }) => {
          res.setHeader('Cache-Control', 'no-store')
          if (!isAdmin(restApi.getCurrentUser({ throwUnauthenticated: false }))) {
            return forbidden(res, 'Only XO administrators can check all VIF locking modes.')
          }
          return this.#strictAdmission(req.params.id, req.params.network, res)
        },
      },
      this.#poolRoute({
        endpoint: '/pools/{id}/sdn_controller',
        method: 'get',
        description:
          "Whether an SDN controller is registered on the pool (vdf#41): XAPI then refuses to lock VIFs, so XO 6 offers a VDF lock at once instead of trying XAPI's first. XAPI's SDN_controller records, which XO's objects don't hold.",
        tags: ['vdf'],
        params: PARAMS_ID,
        responses: [{ status: 200, description: '{ registered }' }],
        callback: async ({ req }) => {
          const xapi = this.#getXapi(req.params.id)
          return { registered: (await xapi.call('SDN_controller.get_all')).length > 0 }
        },
      }),
      this.#poolRoute({
        endpoint: '/pools/{id}/stats',
        method: 'get',
        description:
          'Live view per host: rule hit rates, open connections with the rule that let them in, blocked attempts.',
        tags: ['vdf'],
        params: PARAMS_ID,
        responses: [{ status: 200, description: 'Per-host stats' }],
        callback: async ({ req }) => ({ hosts: await this.#onEachHost(this.#getXapi(req.params.id), 'stats') }),
      }),
      this.#poolRoute({
        endpoint: '/pools/{id}/rule-log',
        method: 'get',
        description:
          'Entries of the per-rule audit log of every host of the pool (rules with `log: true`), oldest first.',
        tags: ['vdf'],
        params: PARAMS_ID,
        query: QUERY_LOG,
        responses: [{ status: 200, description: 'Merged rule log' }],
        callback: async ({ req }) => {
          const args = { lines: String(req.query.lines ?? 200) }
          if (req.query.since !== undefined) {
            args.since = req.query.since
          }
          const hosts = await this.#onEachHost(this.#getXapi(req.params.id), 'rule_log', args)
          const entries = hosts
            .flatMap(({ host, hostName, entries = [] }) => entries.map(entry => ({ ...entry, host, hostName })))
            .sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0))
          return { entries, errors: hosts.filter(host => host.error !== undefined) }
        },
      }),
      this.#poolRoute({
        endpoint: '/pools/{id}/monitor',
        method: 'get',
        description:
          "What the pool's policies in monitor mode would drop if enforced, from every host: per source, VM, protocol, port, policy and rule, with sampled counts and first and last seen, most recently seen first (vdf#13).",
        tags: ['vdf'],
        params: PARAMS_ID,
        query: QUERY_MONITOR,
        responses: [{ status: 200, description: 'Merged monitor report' }],
        callback: async ({ req }) => {
          const args = { lines: String(req.query.lines ?? 500) }
          for (const name of ['policy', 'since']) {
            if (req.query[name] !== undefined) {
              args[name] = String(req.query[name])
            }
          }
          const hosts = await this.#onEachHost(this.#getXapi(req.params.id), 'monitor', args)
          return {
            entries: mergeMonitor(hosts),
            // vdf#86: shadowed tiers past the agents' cap, not checked
            unchecked: mergeUnchecked(hosts),
            keepDays: hosts.find(host => host.keepDays !== undefined)?.keepDays,
            errors: hosts.filter(host => host.error !== undefined),
          }
        },
      }),
      {
        endpoint: '/vifs/actions/check_locking',
        method: 'post',
        scope: 'acl',
        description:
          'Check the XAPI PATCH privileges and VDF lock/unlock permissions for readable VIFs. Does not change them.',
        tags: ['vdf'],
        body: { ids: { type: 'array', items: { type: 'string' } } },
        middlewares: [{ name: 'json' }],
        responses: [{ status: 200, description: 'Per-interface permissions on the current network' }],
        callback: ({ req, restApi }) => this.#lockingRights(restApi.getCurrentUser(), req.body.ids),
      },
      this.#vifRoute({
        endpoint: '/vifs/{id}/actions/vdf_lock',
        method: 'post',
        description:
          "Lock a VIF with VDF (vdf#41), where XAPI refuses to lock it while an SDN controller is registered: sets its allowed addresses, then VIF.other_config['vdf:locking'] = 'locked', locking_mode unchanged. The agent of the VM's host then drops anything else it sends. Refused (409) where an agent can't enforce it (stopped, or older than VDF locks), on a VIF XAPI locks or disables.",
        tags: ['vdf'],
        params: PARAMS_ID,
        body: BODY_VDF_LOCK,
        middlewares: [{ name: 'json' }],
        responses: [
          {
            status: 200,
            description: 'VDF lock requested. Only enforced: true confirms application by the host agent.',
          },
          { status: 409, description: 'VDF cannot lock this interface (error)' },
          { status: 422, description: 'No address given' },
        ],
        callback: context => this.#vdfLock(context),
      }),
      this.#vifRoute({
        endpoint: '/vifs/{id}/actions/vdf_unlock',
        method: 'post',
        description:
          "Remove a VIF's VDF lock (vdf#41): the vdf:locking key goes, its allowed addresses stay unless `clear` is set.",
        tags: ['vdf'],
        params: PARAMS_ID,
        body: BODY_VDF_UNLOCK,
        middlewares: [{ name: 'json' }],
        responses: [
          { status: 200, description: 'Unlocked, or still locked by XAPI' },
          { status: 409, description: 'clear refused on a VIF XAPI locks' },
        ],
        callback: context => this.#vdfUnlock(context),
      }),
    ]
  }
}

// xo-server reads the schema on the default export (registerPlugin), as
// Babel-compiled plugins have it: a named export alone is ignored
const createPlugin = opts => new VdfPlugin(opts)
createPlugin.configurationSchema = configurationSchema
export default createPlugin
