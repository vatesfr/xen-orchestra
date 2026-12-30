import { isIP } from 'node:net'
import { isDeepStrictEqual } from 'node:util'

// XO-wide firewall configuration: groups and policies XO writes into every
// pool in scope, next to the pool's own. Agents never see XO, only their
// pool's document, so a pool keeps enforcing its last document whatever
// happens to XO or to the other pools.
//
// In a pool's document, XO owns every group and policy named `global:*`
// (the agent rejects unknown fields, so names carry the origin) and rule
// ids from GLOBAL_RULE_BASE up (ids must be unique in a document). Global
// policies come first: agents take a tier's policies in document order, so
// in a tier shared with the pool's own policies, the global rules match
// first; the earliest tiers are the global configuration's alone
// (RESERVED_TIERS), so no pool policy comes before them.

export const GLOBAL_PREFIX = 'global:'

// below the agent's tier-default observation points (0xff000000)
export const GLOBAL_RULE_BASE = 0x800000

export const isGlobalName = name => typeof name === 'string' && name.startsWith(GLOBAL_PREFIX)

const globalName = name => GLOBAL_PREFIX + name

export const emptyDocument = () => ({ groups: {}, policies: [] })

// what the pool owns in its document: everything XO didn't write there
export function localPart(document) {
  if (document == null) {
    return emptyDocument()
  }
  const { groups = {}, policies = [], ...rest } = document
  return {
    ...rest,
    groups: Object.fromEntries(Object.entries(groups).filter(([name]) => !isGlobalName(name))),
    policies: policies.filter(policy => !isGlobalName(policy.name)),
  }
}

// what XO wrote in a pool's document
export function globalPart(document) {
  const { groups = {}, policies = [] } = document ?? {}
  return {
    groups: Object.fromEntries(Object.entries(groups).filter(([name]) => isGlobalName(name))),
    policies: policies.filter(policy => isGlobalName(policy.name)),
  }
}

// a policy's rules, ingress and egress (vdf#53)
const allRules = policy => [...(policy.ingress ?? []), ...(policy.egress ?? [])]

// XO core keeps the vdf: tags to pool administrators (reserved-tags.mjs):
// a group on any other tag would be open to whoever may tag VMs. The
// quarantine tag isn't a group criterion either, and networks are network
// tags. Only publishing is
// refused: a document already published is read as it is.
const GROUP_TAG_PREFIX = 'vdf:'
const QUARANTINE_TAG = 'vdf:quarantine'

// a group's networks are network tags (same shape as the XO 6 form's
// isNetworkTag): vdf:net= and a value
const NETWORK_TAG = /^vdf:net=[a-z0-9][a-z0-9._-]*$/

function groupTagErrors(groups) {
  const errors = []
  for (const [name, group] of Object.entries(groups ?? {})) {
    for (const tag of group.tags ?? []) {
      if (tag === QUARANTINE_TAG) {
        errors.push(`group "${name}": tag "${tag}" is the quarantine tag, it can't be a group tag`)
      } else if (typeof tag !== 'string' || !tag.startsWith(GROUP_TAG_PREFIX)) {
        errors.push(`group "${name}": tag "${tag}" is refused, group tags must start with vdf:, e.g. vdf:role=web`)
      }
    }
    for (const tag of group.networks ?? []) {
      if (typeof tag !== 'string' || !NETWORK_TAG.test(tag)) {
        errors.push(`group "${name}": network tag "${tag}" is refused, network tags look like vdf:net=dmz`)
      }
    }
  }
  return errors
}

// Errors XO reports before asking any agent: names and ids that would
// collide once the global configuration is written into a pool.
export function checkGlobalDocument(document) {
  const errors = []
  // a pool's servers and routers are its own (vdf#103): a global group's
  // members in the other pools would come as addresses without MACs
  if ((document.services ?? []).length > 0) {
    errors.push('infrastructure services are declared in each pool, not in the global configuration')
  }
  for (const name of Object.keys(document.groups ?? {})) {
    if (isGlobalName(name)) {
      errors.push(`group "${name}": global names are written without the "${GLOBAL_PREFIX}" prefix`)
    }
  }
  errors.push(...groupTagErrors(document.groups))
  for (const policy of document.policies ?? []) {
    if (isGlobalName(policy.name)) {
      errors.push(`policy "${policy.name}": global names are written without the "${GLOBAL_PREFIX}" prefix`)
    }
    for (const rule of allRules(policy)) {
      if (!(rule.id > 0 && rule.id < GLOBAL_RULE_BASE)) {
        errors.push(`policy "${policy.name}" rule ${rule.id}: global rule ids must be 1..${GLOBAL_RULE_BASE - 1}`)
      }
    }
  }
  return errors
}

// Tiers are evaluated in order, whoever wrote the policies in them: a
// pool's own allow in an earlier tier would decide before a global drop
// (vdf#21). In a pool the global configuration applies to, the emergency
// and securityops tiers are therefore kept for global policies, so that a
// global policy in an earlier or the same tier always wins. A numbered tier
// up to securityops would come first too. Pools out of scope keep every
// tier, and global policies may use any.
export const RESERVED_TIERS = ['emergency', 'securityops']

// the agent's named tiers (agent/policy.go tierNames)
const TIER_VALUES = { emergency: 0, securityops: 25, networkops: 50, platform: 75, application: 100, baseline: 110 }

export const LAST_RESERVED_TIER = TIER_VALUES.securityops

// a policy's tier as a number: application when absent, undefined for a
// name the agent doesn't know (it reports it)
export function tierNumber(tier) {
  if (tier === undefined) {
    return TIER_VALUES.application
  }
  return typeof tier === 'number' ? tier : TIER_VALUES[tier]
}

const inReservedTier = policy => {
  const tier = tierNumber(policy.tier)
  return tier !== undefined && tier <= LAST_RESERVED_TIER
}

// the pool's own policies in a tier kept for global policies
export const reservedTierPolicies = document =>
  localPart(document)
    .policies.filter(inReservedTier)
    .map(policy => policy.name)

// "a", "b": the pool's own policies to move before it can publish
export const reservedTiersError = names =>
  `the global configuration applies to this pool, where the tiers up to securityops are kept for global policies: move ${names.map(name => `"${name}"`).join(', ')} to networkops or a later tier`

// Errors in a pool's own part: ids XO keeps for the global rules, and, in
// a pool the global configuration applies to (globalScope), the tiers kept
// for global policies.
export function checkLocalDocument(document, { globalScope = false } = {}) {
  const errors = groupTagErrors(localPart(document).groups)
  for (const policy of localPart(document).policies) {
    for (const rule of allRules(policy)) {
      if (rule.id >= GLOBAL_RULE_BASE) {
        errors.push(
          `policy "${policy.name}" rule ${rule.id}: ids from ${GLOBAL_RULE_BASE} up are kept for global rules`
        )
      }
    }
  }
  const reserved = globalScope ? reservedTierPolicies(document) : []
  if (reserved.length > 0) {
    errors.push(reservedTiersError(reserved))
  }
  return errors
}

// A pool's document: XO's global configuration (when the pool is in
// scope), then the pool's own part. remoteIps adds, per global group, the
// IPs of its members in the other pools in scope: agents resolve tags in
// their own pool only.
export function compose(local, global, remoteIps = {}) {
  const own = localPart(local)
  const groups = {}
  const policies = []
  if (global != null) {
    for (const [name, group] of Object.entries(global.groups ?? {})) {
      const remote = remoteIps[name] ?? []
      // Already sorted and unique when prepared for a sync pass.
      const ips =
        !group.ips?.length && remote.every((ip, i) => i === 0 || remote[i - 1] < ip)
          ? remote
          : [...new Set([...(group.ips ?? []), ...remote])].sort()
      groups[globalName(name)] = { ...group, ips }
    }
    const peer = name => (name === 'any' ? 'any' : globalName(name))
    for (const policy of global.policies ?? []) {
      const composed = {
        ...policy,
        name: globalName(policy.name),
        appliedTo: globalName(policy.appliedTo),
        ingress: (policy.ingress ?? []).map(rule => ({
          ...rule,
          id: GLOBAL_RULE_BASE + rule.id,
          from: peer(rule.from),
        })),
      }
      // egress rules (vdf#53): their destinations
      if (policy.egress !== undefined) {
        composed.egress = policy.egress.map(rule => ({ ...rule, id: GLOBAL_RULE_BASE + rule.id, to: peer(rule.to) }))
      }
      policies.push(composed)
    }
  }
  return withFormatVersion({ ...own, groups: { ...groups, ...own.groups }, policies: [...policies, ...own.policies] })
}

// version 4 when a policy (global or the pool's own) is in monitor mode:
// agents before monitor mode must reject the document (vdf#13); without a
// version 4 nothing needs any more
// version 7 when a group is scoped to networks (vdf#36): agents before
// them must reject the document rather than widen the groups
// version 9 when it declares infrastructure services (vdf#103)
export function withFormatVersion(document) {
  const required = Math.max(
    document.policies.some(policy => policy.mode === 'monitor') ? 4 : 0,
    Object.values(document.groups ?? {}).some(group => (group.networks ?? []).length > 0) ? 7 : 0,
    (document.services ?? []).length > 0 ? 9 : 0
  )
  const managed =
    document.version === undefined || document.version === 4 || document.version === 7 || document.version === 9
  if (required > 0) {
    return { ...document, version: managed ? required : Math.max(document.version, required) }
  }
  if (document.version !== undefined && managed) {
    const { version: _, ...rest } = document
    return rest
  }
  return document
}

// The agent compacts policies before hashing and publishing. Send that
// same representation to avoid spending the XAPI request budget on indenting.
export const serialize = document => JSON.stringify(document)

// key order doesn't matter when comparing documents
export function canonical(value) {
  if (Array.isArray(value)) {
    return value.map(canonical)
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map(key => [key, canonical(value[key])])
    )
  }
  return value
}

// Compare matching documents without re-encoding the (potentially large)
// arrays of addresses. JSON equivalence still decides, e.g. for absent
// vs undefined properties.
export const sameDocument = (a, b) =>
  isDeepStrictEqual(a, b) || JSON.stringify(canonical(a)) === JSON.stringify(canonical(b))

// in-sync: the pool enforces what XO's global configuration says, remote
// members included; behind: it enforces something else (a pool that was
// unreachable at publish, members that changed, an edit made outside XO);
// not-published: no global part at all yet; out-of-scope: XO has nothing
// to write there (stale-global: but an old global part is still there).
export function poolSyncState({ inScope, published, expected }) {
  const actual = globalPart(published)
  const hasGlobal = hasGlobalPart(published)
  if (!inScope) {
    return hasGlobal ? 'stale-global' : 'out-of-scope'
  }
  if (sameDocument(actual, globalPart(expected))) {
    return 'in-sync'
  }
  return hasGlobal ? 'behind' : 'not-published'
}

export const inScope = (scope, poolId) => scope?.all === true || (scope?.pools ?? []).includes(poolId)

// VDF LOCK (vdf#41): where XAPI refuses VIF locking (an SDN controller is
// registered), VDF enforces a VIF's allowed addresses itself when its
// other_config has this key. XAPI shows such a VIF unlocked.
export const VDF_LOCKING_KEY = 'vdf:locking'

export const hasVdfLock = vif => vif?.other_config?.[VDF_LOCKING_KEY] === 'locked'

// host.other_config["vdf:status"], written by each host's agent
export const STATUS_KEY = 'vdf:status'

export function hostStatus(otherConfig) {
  try {
    const status = JSON.parse(otherConfig?.[STATUS_KEY] ?? '')
    return status !== null && typeof status === 'object' ? status : undefined
  } catch {
    return undefined
  }
}

// a heartbeat this far ahead of XO's clock is still read as current (clock
// skew); further ahead, it says nothing about now
export const FUTURE_HEARTBEAT_MS = 60e3

// an agent that stopped cleanly (SIGTERM) says so as it exits: what its
// status says no longer holds (agent stoppingStatus)
export const isStopping = status => status?.stopping !== undefined && status.stopping !== null && status.stopping !== ''

// Same reading as `vdf-agent status` and XO 6: a heartbeat older than
// twice its period means the agent is stopped or stuck, as does a stop
// status.
export function isFresh(status, now = Date.now()) {
  if (isStopping(status)) {
    return false
  }
  const heartbeat = Date.parse(status?.heartbeat ?? '')
  const period = typeof status?.heartbeatSec === 'number' && status.heartbeatSec > 0 ? status.heartbeatSec : 600
  return !Number.isNaN(heartbeat) && heartbeat - now <= FUTURE_HEARTBEAT_MS && now - heartbeat <= 2 * period * 1000
}

// a list of VIF uuids an agent reports: anything else is no list
const uuidList = value => (Array.isArray(value) ? value.filter(uuid => typeof uuid === 'string') : [])

// an agent that supports VDF locks as XO reads them: vdfLock, and the
// list of those it enforces (agents in between had vdfLock without it)
export const supportsVdfLock = status => status?.locking?.vdfLock === true && Array.isArray(status.locking.vdfEnforced)

// The VDF locks a host's agent enforces now (vdf#41): undefined when it
// enforces none (a host not running, no status, a stopped, stopping or
// stuck agent, one before VDF locks, no heartbeat period: the agent's own
// rule, lock.go enforces), else the VIFs it reports enforcing (a complete
// list) and those it reports it can't.
export function vdfLockEnforcement(status, { now = Date.now(), live = true } = {}) {
  if (
    !live ||
    status === undefined ||
    !(typeof status.heartbeatSec === 'number' && status.heartbeatSec > 0) ||
    !isFresh(status, now) ||
    !supportsVdfLock(status)
  ) {
    return undefined
  }
  const enforcedAllowed = status.locking.vdfEnforcedAllowed
  return {
    enforced: new Set(uuidList(status.locking.vdfEnforced)),
    unenforced: new Set(uuidList(status.locking.vdfUnenforced)),
    // per VIF, the addresses its gate enforces now (arrays of strings only)
    allowed: new Map(
      enforcedAllowed !== null && typeof enforcedAllowed === 'object' && !Array.isArray(enforcedAllowed)
        ? Object.entries(enforcedAllowed).filter(
            ([, list]) => Array.isArray(list) && list.every(ip => typeof ip === 'string')
          )
        : []
    ),
  }
}

// an address as agents write it (IPv4 dotted, IPv6 RFC 5952 lower case),
// anything else as it is
export function canonicalIp(ip) {
  const text = String(ip).trim()
  const version = isIP(text)
  return version === 6 ? new URL(`http://[${text}]`).hostname.slice(1, -1) : version === 4 ? text : String(ip)
}

// the same addresses, whatever their order and writing
export function sameAddresses(listA, listB) {
  const setA = new Set(listA.map(canonicalIp))
  const setB = new Set(listB.map(canonicalIp))
  return setA.size === setB.size && [...setA].every(ip => setB.has(ip))
}

// a VIF's allowed addresses in XAPI now (XO's object, or XAPI's record)
const allowedOf = vif => [
  ...(vif.allowedIpv4Addresses ?? vif.ipv4_allowed ?? []),
  ...(vif.allowedIpv6Addresses ?? vif.ipv6_allowed ?? []),
]

// A VIF whose addresses VDF enforces: the key, the agent of the VM's host
// listing it as enforced, and its gate enforcing the addresses XAPI holds
// now (vdfEnforcedAllowed: a hung agent may still enforce the previous
// ones, now another VM's). XAPI's own lock is told apart by the caller.
// Positive only: a VIF the agent hasn't listed yet (just locked,
// hot-plugged, or on a VM that just migrated there), or whose change it
// hasn't applied, isn't.
export function isVdfLocked(vif, enforcement) {
  const uuid = vif.uuid ?? vif.id
  const enforcedAllowed = enforcement?.allowed.get(uuid)
  return (
    hasVdfLock(vif) &&
    enforcement !== undefined &&
    enforcement.enforced.has(uuid) &&
    enforcedAllowed !== undefined &&
    sameAddresses(enforcedAllowed, allowedOf(vif))
  )
}

// an unspecified, broadcast or multicast address: never a source, so an
// allowed list holding one isn't what the guest sends from (agent
// specialAddr)
export function isSpecialIp(ip) {
  const address = canonicalIp(ip)
  const version = isIP(address)
  if (version === 4) {
    const first = Number(address.split('.')[0])
    return address === '0.0.0.0' || address === '255.255.255.255' || (first >= 224 && first <= 239)
  }
  return version === 6 && (address === '::' || /^ff/.test(address))
}

// an allowed list holding a prefix (XAPI accepts CIDRs: a lock to it lets
// the guest use any address in it) or a special address, set through
// XO's lock or straight through XAPI: its addresses aren't trusted
export const hasPrefix = vif =>
  [
    ...(vif.allowedIpv4Addresses ?? vif.ipv4_allowed ?? []),
    ...(vif.allowedIpv6Addresses ?? vif.ipv6_allowed ?? []),
  ].some(ip => typeof ip !== 'string' || ip.includes('/') || isSpecialIp(ip))

// IPv6 link-local (fe80::/10): per link, meaningless on another host; a
// lock may allow one (the guest's own, random or stable-privacy), it's no
// member address
export const isLinkLocal = ip => isIP(String(ip)) === 6 && /^fe[89ab][0-9a-f]:/.test(canonicalIp(ip))

const usableIp = ip => typeof ip === 'string' && !ip.includes('/') && !isLinkLocal(ip)

const sortedIps = ips => [...new Set(ips.filter(usableIp))].sort()

// A VM's interfaces as agents see them (agent/inventory.go vmIfaces,
// vdf#36): each VIF with its network's tags and its own addresses, a
// locked VIF's allowed ones (trusted), else what the guest reports for its
// device ("N/ipv4/0"…, untrusted). Addresses the guest reports for a
// device the VM has no VIF for count nowhere: the guest writes those keys
// itself, and counting them would let a fully locked VM add any address to
// its groups, which XO would then write into every other pool (the agent's
// own fix, vdf b6846f8). A disabled VIF (itself, or its network's default) sends nothing: what its
// guest reports doesn't count, as for agents. A VIF locked by VDF counts
// as locked while the agent of the VM's host reports enforcing its lock
// (vdf#41), else as an unlocked one. A lock whose allowed list holds a
// prefix keeps its addresses, untrusted.
// networkOf: a VIF's network object, if XO knows it; enforcement: the VDF
// locks the VM's host enforces (vdfLockEnforcement).
export function vmIfaces(vm, vifs, networkOf = () => undefined, enforcement = undefined) {
  const reported = new Map()
  for (const [key, ip] of Object.entries(vm.addresses ?? {})) {
    const device = key.split('/')[0]
    reported.set(device, [...(reported.get(device) ?? []), ip])
  }
  const ifaces = vifs.map(vif => {
    const network = networkOf(vif)
    // a network's default is unlocked or disabled, never locked
    const disabled =
      vif.lockingMode === 'disabled' || (vif.lockingMode === 'network_default' && network?.defaultIsLocked === true)
    const locked = vif.lockingMode === 'locked' || (!disabled && isVdfLocked(vif, enforcement))
    return {
      device: String(vif.device),
      network: vif.$network,
      netTags: network?.tags ?? [],
      ips: disabled
        ? []
        : sortedIps(
            locked
              ? [...(vif.allowedIpv4Addresses ?? []), ...(vif.allowedIpv6Addresses ?? [])]
              : (reported.get(String(vif.device)) ?? [])
          ),
      // a lock to a prefix lets the guest pick in it
      trusted: locked && !hasPrefix(vif),
      ...(disabled ? { disabled: true } : {}),
    }
  })
  return ifaces.sort((a, b) => (a.device < b.device ? -1 : a.device > b.device ? 1 : 0))
}

// What a set of interfaces adds up to: their addresses, trusted when one
// is locked and none has addresses from the guest (agent: ifaceAddrs).
function ifaceIps(ifaces) {
  return {
    ips: sortedIps(ifaces.flatMap(iface => iface.ips)),
    trusted: ifaces.some(iface => iface.trusted) && !ifaces.some(iface => !iface.trusted && iface.ips.length > 0),
  }
}

// A VM's IPs as agents count them for a group without networks: all its
// interfaces'.
export const vmIps = (vm, vifs, networkOf, enforcement) => ifaceIps(vmIfaces(vm, vifs, networkOf, enforcement))

// what XO knows of a running VM, enough to resolve global groups and to
// spot an address held twice; kept for a pool XO can't reach (fail static)
export function vmRecord(vm, vifs, networkOf, enforcement) {
  const ifaces = vmIfaces(vm, vifs, networkOf, enforcement)
  return {
    vm: vm.id,
    vmName: vm.name_label,
    pool: vm.$pool,
    tags: vm.tags,
    ...ifaceIps(ifaces),
    ifaces,
  }
}

// enforcementOf: the VDF locks a running VM's host enforces
export const runningVmRecords = (vms, vifsOf, networkOf, enforcementOf = () => undefined) =>
  vms.filter(vm => vm.power_state === 'Running').map(vm => vmRecord(vm, vifsOf(vm), networkOf, enforcementOf(vm)))

const isMember = (record, group) => (group.tags ?? []).length > 0 && group.tags.every(tag => record.tags.includes(tag))

// a member's addresses as a group sees them: all, or with networks those
// of its interfaces on a network carrying them all (a record saved before
// interfaces were known has none there)
function memberIps(record, group) {
  const networks = group.networks ?? []
  if (networks.length === 0) {
    return { ips: record.ips, trusted: record.trusted }
  }
  const ifaces = (record.ifaces ?? []).filter(iface => networks.every(tag => iface.netTags.includes(tag)))
  return ifaces.length === 0 ? undefined : ifaceIps(ifaces)
}

// Members of each global group, in every pool in scope: running VMs
// carrying all the group's tags, with their IPs (on the group's networks).
export function globalMembers({ global, records, scope }) {
  const members = {}
  for (const [name, group] of Object.entries(global?.groups ?? {})) {
    members[name] = records
      .filter(record => inScope(scope, record.pool) && isMember(record, group))
      .flatMap(({ tags, ifaces, ...member }) => {
        const scoped = memberIps({ ...member, ifaces }, group)
        return scoped === undefined ? [] : [{ ...member, ...scoped }]
      })
  }
  return members
}

// IPs held by more than one running VM, whatever their pool
export function duplicateAddresses(records) {
  const holders = new Map()
  for (const record of records) {
    for (const ip of record.ips) {
      const list = holders.get(ip)
      if (list === undefined) {
        holders.set(ip, [record])
      } else {
        list.push(record)
      }
    }
  }
  return new Map(
    [...holders]
      .filter(([, list]) => list.some(record => record.vm !== list[0].vm))
      .sort(([a], [b]) => (a < b ? -1 : 1))
  )
}

const vmRef = ({ vm, vmName, pool }) => ({ vm, vmName, pool })

// A member's IP that another VM holds too (reused by DHCP, a clone, a
// guest that set it): other pools can't tell the two apart, so it's left out
// of the remote IPs at once, instead of letting the other VM in as a member
// (approach notes §10.6).
export function memberConflicts(members, duplicates) {
  const conflicts = []
  for (const [group, list] of Object.entries(members)) {
    const memberIds = new Set(list.map(member => member.vm))
    for (const member of list) {
      for (const ip of member.ips) {
        const others = (duplicates.get(ip) ?? []).filter(record => !memberIds.has(record.vm))
        if (others.length > 0) {
          conflicts.push({ group, ip, member: vmRef(member), holders: others.map(vmRef) })
        }
      }
    }
  }
  return conflicts
}

// Members across pools only make sense if the pools share a routed address
// space: the same IP on VMs of two pools in scope says they may not (two
// private networks numbered alike), or that an address is used twice.
export function addressOverlaps(duplicates, scope) {
  const overlaps = []
  for (const [ip, holders] of duplicates) {
    const inScopeHolders = holders.filter(record => inScope(scope, record.pool))
    if (new Set(inScopeHolders.map(record => record.pool)).size > 1) {
      overlaps.push({ ip, holders: inScopeHolders.map(vmRef) })
    }
  }
  return overlaps
}

// Once per pass and group, sort the addresses and remember which pool, if
// any, is the sole source of each. A pool resolves its own members locally
// but still needs a shared IP when another pool has a member with it.
export function prepareRemoteIps(members, conflicts = []) {
  const excluded = new Set(conflicts.map(({ group, ip }) => `${group}\x00${ip}`))
  const groups = Object.entries(members).map(([name, list]) => {
    const source = new Map()
    for (const { pool, ips } of list) {
      for (const ip of ips) {
        if (!excluded.has(`${name}\x00${ip}`)) {
          source.set(ip, source.has(ip) && source.get(ip) !== pool ? null : pool)
        }
      }
    }
    const ips = [...source.keys()].sort()
    const pools = ips.map(ip => source.get(ip))
    const local = new Set(pools)
    return { name, ips, pools, local }
  })
  return poolId =>
    Object.fromEntries(
      groups.map(({ name, ips, pools, local }) => [
        name,
        local.has(poolId) ? ips.filter((_, i) => pools[i] !== poolId) : ips,
      ])
    )
}

export const remoteIpsFor = (poolId, members, conflicts) => prepareRemoteIps(members, conflicts)(poolId)

// A pool takes the global configuration of one XO only: the first one to
// write a global part there records itself in the pool's other_config, and
// the others leave that pool's global part alone until an administrator
// takes the pool over.
export const OWNER_KEY = 'vdf:global.owner'

export function poolOwner(otherConfig) {
  try {
    const owner = JSON.parse(otherConfig?.[OWNER_KEY] ?? '')
    return typeof owner?.id === 'string' ? owner : undefined
  } catch {
    return undefined
  }
}

// a pool's own part with the global part it already holds: what XO
// publishes for a pool another XO owns
export function keepGlobalPart(local, published) {
  const own = localPart(local)
  const global = globalPart(published)
  return { ...own, groups: { ...global.groups, ...own.groups }, policies: [...global.policies, ...own.policies] }
}

export function hasGlobalPart(document) {
  const { groups, policies } = globalPart(document)
  return Object.keys(groups).length > 0 || policies.length > 0
}

// HOSTS THAT CAN'T ENFORCE (vdf#141 follow-up): a VM the firewall protects,
// started on or moved to a host whose agent is missing or not working, runs
// there unfiltered. XO refuses to put it there (the placement guard) and
// says where it runs anyway (started or moved outside XO).

// on a network: its interfaces get no VDF flows (storage, transit…)
export const UNPROTECTED_TAG = 'vdf:unprotected'

// A pool VDF manages, as XO 6 reads it (useVdfAvailability): a host's agent
// wrote a status there (once: a status outlives a stopped agent), or a
// policy is published (vdf:policy, vdf:policy.v2…). In another, nothing
// was ever filtered: no VM is less protected for starting there.
export const managesVdf = (poolOtherConfig, poolHosts) =>
  poolHosts.some(host => host.otherConfig?.[STATUS_KEY] !== undefined) ||
  Object.keys(poolOtherConfig ?? {}).some(key => key.startsWith('vdf:policy'))

/**
 * Whether a host's agent enforces a policy, from its status (hostStatus) and
 * the id of the document published in its pool (publishedPolicy().docId, ''
 * for none). The reading and the states of XO 6's hostState, and its
 * hostEnforces (web: vdf-status.util.ts): a working agent enforces, whatever
 * policy it holds; one missing or stopped or stuck enforces nothing, and a VM
 * there runs unfiltered. Same thresholds as `vdf-agent status` (isFresh: a
 * heartbeat older than twice its period, or a stop status). Whether the host
 * runs is the caller's: a halted host enforces nothing, and runs nothing.
 *
 * - not enforcing: `missing` (no status, no agent ever wrote one; XO 6's
 *   unknown), `stopped` (the agent stopped cleanly: its stop status; XO 6's
 *   stale) and `stale` (its heartbeat is too old, or ahead of XO's clock past
 *   the skew it allows, FUTURE_HEARTBEAT_MS);
 * - enforcing: `rejected` (it rejected a published document and keeps
 *   enforcing its last valid one: a forced publish, vdf#2, must not lock
 *   VMs out of the host), `up-to-date`, `error` (applied, but not everywhere:
 *   its errors say where) and `behind` (it hasn't applied the published
 *   document yet: converging, it reports it once applied).
 *
 * @returns {{ enforces: boolean, state: string, reason?: string, since?: string }}
 *   the reason in words, naming the host, when it doesn't enforce; since: the
 *   last time it said anything (its heartbeat, or when it stopped)
 */
export function hostEnforcement(host, status, publishedDocId, now = Date.now()) {
  const agent = `the firewall agent on host "${host.name_label ?? host.id}"`
  if (status === undefined) {
    return { enforces: false, state: 'missing', reason: `no firewall agent on host "${host.name_label ?? host.id}"` }
  }
  if (isStopping(status)) {
    return {
      enforces: false,
      state: 'stopped',
      reason: `${agent} stopped at ${status.stopping}`,
      since: status.stopping,
    }
  }
  if (!isFresh(status, now)) {
    const heartbeat = Date.parse(status.heartbeat ?? '')
    if (Number.isNaN(heartbeat)) {
      return { enforces: false, state: 'stale', reason: `${agent} has never reported a heartbeat` }
    }
    return {
      enforces: false,
      state: 'stale',
      reason:
        heartbeat > now
          ? `${agent} reports a heartbeat ahead of XO's clock (${status.heartbeat}): it says nothing about now`
          : `${agent} has not reported since ${status.heartbeat}`,
      since: status.heartbeat,
    }
  }
  if (typeof status.rejected === 'string' && status.rejected !== '') {
    return { enforces: true, state: 'rejected' }
  }
  if ((status.published ?? '') !== publishedDocId || (status.doc ?? '') !== publishedDocId) {
    return { enforces: true, state: 'behind' }
  }
  return { enforces: true, state: Array.isArray(status.errors) && status.errors.length > 0 ? 'error' : 'up-to-date' }
}

// the interfaces of a VM (their networks' tags) a group selects: a group on
// networks alone (vdf#98) those on its networks, whatever the VM's tags;
// another one, if the VM carries all its tags, those on all its networks
// (every one without networks)
function selectedInterfaces(group, tags, ifaces) {
  const groupTags = arrayOf(group.tags)
  const networks = arrayOf(group.networks)
  const onNetworks = ifaces.filter(iface => networks.every(tag => iface.netTags.includes(tag)))
  if (groupTags.length === 0) {
    return networks.length === 0 ? [] : onNetworks
  }
  return groupTags.every(tag => tags.includes(tag)) ? onNetworks : []
}

/**
 * What protects a VM in a pool: `vdf:quarantine` if it carries it, and the
 * enforced policies (not in monitor mode) applied to a group that selects
 * one of its interfaces, in the pool's documents (the one published there,
 * the global configuration, composed). Nothing when every interface is on a
 * `vdf:unprotected` network, or it has none. A VM nothing protects is not
 * the firewall's business, wherever it runs.
 *
 * @param {object} params
 * @param {string[]} params.tags - the VM's tags
 * @param {{ netTags: string[] }[]} params.ifaces - its interfaces, by the tags
 *   of their network (none when it isn't known)
 * @param {Array<object | null | undefined>} params.documents
 * @returns {string[]} `vdf:quarantine` and the names of the policies, none if
 *   the VM isn't protected
 */
// a document's list as agents read it: anything else is none (a document
// published outside XO is read as it is)
const arrayOf = value => (Array.isArray(value) ? value : [])

export function vmProtections({ tags = [], ifaces, documents }) {
  const covered = ifaces.filter(iface => !iface.netTags.includes(UNPROTECTED_TAG))
  if (covered.length === 0) {
    return []
  }
  const protections = new Set(tags.includes(QUARANTINE_TAG) ? [QUARANTINE_TAG] : [])
  for (const document of documents) {
    for (const policy of arrayOf(document?.policies)) {
      const group = typeof policy?.appliedTo === 'string' ? document.groups?.[policy.appliedTo] : undefined
      if (
        policy?.mode !== 'monitor' &&
        group !== null &&
        typeof group === 'object' &&
        selectedInterfaces(group, tags, covered).length > 0
      ) {
        protections.add(policy.name)
      }
    }
  }
  return [...protections]
}

// A static peer (including a remote IP injected by XO) is matched by
// address. Report only affected policy/group pairs, never inventory details.
export function staticPeerRisks(document, records) {
  const policies = arrayOf(document?.policies).flatMap(policy => {
    const groups = new Set([...arrayOf(policy?.ingress).map(r => r?.from), ...arrayOf(policy?.egress).map(r => r?.to)])
    const peers = [...groups].filter(name => name && name !== 'any' && arrayOf(document.groups?.[name]?.ips).length > 0)
    return peers.length ? [{ policy, peers }] : []
  })
  if (!policies.length) return []
  const active = records().filter(vm => !vm.stale && !vm.tags.includes(QUARANTINE_TAG))
  const exposed = new Set()
  for (const vm of active) {
    for (const iface of vm.ifaces ?? []) {
      if (!iface.disabled && !iface.trusted && iface.network) exposed.add(iface.network)
    }
  }
  if (!exposed.size) return []
  const matches = new Map()
  return policies.flatMap(({ policy, peers }) => {
    const group = document.groups?.[policy.appliedTo]
    if (!group) return []
    if (!matches.has(group)) {
      matches.set(
        group,
        active.some(vm =>
          selectedInterfaces(group, vm.tags, vm.ifaces ?? []).some(
            iface => !iface.disabled && !iface.netTags.includes(UNPROTECTED_TAG) && exposed.has(iface.network)
          )
        )
      )
    }
    return matches.get(group) ? peers.map(peer => ({ policy: policy.name, peer })) : []
  })
}
