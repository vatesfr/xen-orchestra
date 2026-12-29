import { coverageIntent, coverageEvidence, type CoverageHost } from '@/modules/vdf/utils/vdf-coverage.util.ts'
import { expect, it } from 'vitest'

it('matches only the selected VIF on a multi-homed VM', () => {
  const groups = { web: { tags: ['web'], networks: ['front'] } }
  const policy = { name: 'web', appliedTo: 'web', default: 'drop' as const, ingress: [] }
  const doc = { groups, policies: [policy] }
  expect(coverageIntent(doc, ['web'], ['back'])).toBe('none')
  expect(coverageIntent(doc, ['web'], ['front'])).toBe('enforce')
  expect(coverageIntent(doc, ['web'], ['front', 'vdf:unprotected'])).toBe('excluded')
  expect(coverageIntent(doc, ['vdf:quarantine'], [])).toBe('quarantine')
  expect(coverageIntent({ ...doc, policies: [{ ...policy, mode: 'monitor' }] }, ['web'], ['front'])).toBe('monitor')
  expect(coverageIntent(doc, ['web'], undefined)).toBe('unknown')
})
it('requires a current host, a matching receipt and this VIF in the same report', () => {
  const status = { desiredRevision: 'a', appliedRevision: 'a', guardedVifs: ['id'] }
  const host: CoverageHost = { host: { name_label: 'one' }, state: 'up-to-date', status }
  expect(coverageEvidence(host, 'a')('id')).toBe('confirmed')
  expect(coverageEvidence(host, 'b')('id')).toBe('pending')
  expect(coverageEvidence(host, undefined)('id')).toBe('unverified')
  expect(coverageEvidence(host, 'a')('another')).toBe('unverified')
  expect(coverageEvidence({ ...host, state: 'stale' }, 'a')('id')).toBe('stale')
  expect(coverageEvidence({ ...host, status: { ...status, applying: 'a' } }, 'a')('id')).toBe('pending')
  expect(coverageEvidence({ ...host, status: { ...status, guardedMore: 2 } }, 'a')('another')).toBe('partial')
})
