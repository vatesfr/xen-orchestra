import type { VdfPolicy } from '@/modules/vdf/types.ts'
import { interfaceDefaults } from '@/modules/vdf/utils/vdf-policy.util.ts'
import { it, expect } from 'vitest'

const groups = { all: { tags: ['db'] }, front: { tags: ['db'], networks: ['front'] }, back: { networks: ['back'] } }
const policies: VdfPolicy[] = [
  { name: 'global:secure', appliedTo: 'front', default: 'drop', ingress: [], egressDefault: 'pass' },
  { name: 'local', appliedTo: 'all', default: 'pass', egressDefault: 'allow', ingress: [] },
  { name: 'tie', appliedTo: 'front', default: 'drop', ingress: [] },
  { name: 'back-only', appliedTo: 'back', default: 'allow', ingress: [] },
  { name: 'watch', appliedTo: 'all', default: 'drop', egressDefault: 'drop', ingress: [], mode: 'monitor' },
]
it('shows the same default winner as Trace for each interface and direction', () => {
  const front = interfaceDefaults(policies, groups, ['db'], ['front'])
  expect(front).toMatchObject([
    { direction: 'ingress', winner: 'global:secure', action: 'drop' },
    { direction: 'egress', winner: 'local', action: 'allow' },
  ])
  expect(front[1].contributors.map(c => c.name)).toEqual(['global:secure', 'local'])
  expect(interfaceDefaults(policies, groups, ['db'], ['back'])[0].winner).toBe('back-only')
  expect(interfaceDefaults(policies, groups, ['db'], ['other'])[0]).toMatchObject({ winner: undefined, action: 'pass' })
  expect(interfaceDefaults(policies, groups, ['db'], ['vdf:unprotected', 'front'])).toEqual([])
  expect(interfaceDefaults(policies, groups, [], ['front'])).toEqual([])
})
