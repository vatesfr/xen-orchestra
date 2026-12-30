import type { VdfInterface } from '@/modules/vdf/composables/vdf-interfaces.composable.ts'
import type { VdfGlobalMember, VdfPolicy } from '@/modules/vdf/types.ts'

type Source = 'guest' | 'vdf-unenforced' | 'xapi' | 'vdf' | 'unknown' | 'stale'
type Origin = { source: Source; trusted: boolean; device?: string; pool?: string; vm?: string }
type Interface = Pick<VdfInterface, 'lock' | 'untrusted' | 'ips'> & { vif: { device: string } }

// Keep duplicate addresses on separate NICs separate. A prefix is not an
// identity guarantee, even when some addresses in the list are exact.
export function addressOrigins(interfaces: Interface[], running: boolean) {
  return interfaces.flatMap(({ lock, untrusted, ips, vif }) => {
    if (lock === 'disabled') return []
    const source: Source = lock === 'unlocked' ? 'guest' : lock
    return ips.map(ip => ({
      ip,
      source,
      device: vif.device,
      trusted: running && !untrusted && (lock === 'xapi' || lock === 'vdf'),
    }))
  })
}

// Attribute only published IPs, within the caller's visible global members.
// Do not guess which interface supplied an IP from a VM-wide trust bit.
export function remoteOrigins(
  pool: string,
  ips: string[],
  members: VdfGlobalMember[],
  resolve: (member: VdfGlobalMember) => Interface[]
) {
  const result = new Map<string, Origin[]>()
  const published = new Set(ips)
  for (const member of members) {
    if (member.pool === pool) continue
    const origins = addressOrigins(member.stale ? [] : resolve(member), true)
    for (const ip of member.ips) {
      if (!published.has(ip)) continue
      const matches: Origin[] = origins.filter(row => row.ip === ip)
      if (!matches.length) matches.push({ source: member.stale ? 'stale' : 'unknown', trusted: false })
      const rows = result.get(ip) ?? []
      for (const origin of matches) rows.push({ ...origin, pool: member.poolName ?? member.pool, vm: member.vmName })
      result.set(ip, rows)
    }
  }
  return result
}

// A cached lock is evidence from the last contact, not a current guarantee.
// Ignore remote IPs XO excluded from the local group (e.g. address conflicts).
export function unverifiedRemoteMembers(pool: string, ips: string[], members: VdfGlobalMember[]) {
  const published = new Set(ips)
  return members.filter(
    member => member.pool !== pool && (member.stale || !member.trusted) && member.ips.some(ip => published.has(ip))
  )
}

export function policyGroupWarnings(policy: VdfPolicy, count: (group: string) => number) {
  const names = new Set([
    policy.appliedTo,
    ...policy.ingress.map(rule => rule.from),
    ...(policy.egress ?? []).map(rule => rule.to),
  ])
  return [...names].flatMap(name => {
    if (!name || name === 'any') return []
    const n = count(name)
    return n === 0 ? [] : [{ name, n }]
  })
}
