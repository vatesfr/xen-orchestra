import { it, expect } from 'vitest'
import { addressOrigins, remoteOrigins, policyGroupWarnings, unverifiedRemoteMembers } from './vdf-origin.util.ts'

const ips = ['192.0.2.1']
const xapi = { vif: { device: '0' }, lock: 'xapi' as const, ips, untrusted: false }
const vdf = { ...xapi, vif: { device: '1' }, lock: 'vdf' as const }
it('keeps interface-specific provenance and never vouches for prefix or inactive locks', () => {
  expect(addressOrigins([xapi, vdf, { ...xapi, lock: 'disabled' }], true)).toMatchObject([
    { source: 'xapi', trusted: true },
    { source: 'vdf', device: '1', trusted: true },
  ])
  expect(
    addressOrigins(
      [
        { ...vdf, untrusted: true },
        { ...xapi, lock: 'unlocked' },
        { ...vdf, lock: 'vdf-unenforced' },
      ],
      true
    )
  ).toMatchObject([
    { trusted: false },
    { source: 'guest', trusted: false },
    { source: 'vdf-unenforced', trusted: false },
  ])
  expect(addressOrigins([xapi], false)[0].trusted).toBe(false)
})
it('only annotates published remote addresses, and marks stale or ambiguous evidence', () => {
  const member = { pool: 'b', vm: 'id', vmName: 'guest', ips: [...ips, '::1'], trusted: true }
  const rows = remoteOrigins(
    'a',
    ips,
    [member, { ...member, pool: 'a' }, { ...member, pool: 'c', stale: true }, { ...member, pool: 'd' }],
    m => (m.pool === 'd' ? [] : [vdf])
  )
  expect(rows.size).toBe(1)
  expect(rows.get(ips[0])).toMatchObject([
    { pool: 'b', device: '1', trusted: true },
    { pool: 'c', source: 'stale', trusted: false },
    { pool: 'd', source: 'unknown', trusted: false },
  ])
})
it('counts each relevant group once, including egress peers', () => {
  expect(
    policyGroupWarnings(
      {
        name: 'p',
        appliedTo: 'g',
        default: 'pass',
        ingress: [{ id: 1, from: 'g', proto: 'any' }],
        egress: [{ id: 2, to: 'out', proto: 'any' }],
      },
      () => 2
    )
  ).toEqual([
    { name: 'g', n: 2 },
    { name: 'out', n: 2 },
  ])
})

it('counts stale published members once even when they used to be trusted', () => {
  const member = { pool: 'b', vm: 'id', vmName: 'guest', ips, trusted: true }
  const offline = { ...member, stale: true, pool: 'c', ips: [...ips, '2001:db8::1'] }
  const unlocked = { ...member, pool: 'd', trusted: false }
  expect(
    unverifiedRemoteMembers('a', offline.ips, [
      member,
      offline,
      unlocked,
      { ...unlocked, pool: 'a' },
      { ...unlocked, ips: ['192.0.2.2'] },
    ])
  ).toEqual([offline, unlocked])
})
