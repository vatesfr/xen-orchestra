import type { KubernetesStatus } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { getKubernetesStatusSortValue } from '@/modules/kubernetes/utils/kubernetes-status-sort-value.util.ts'

function sortStatuses(statuses: KubernetesStatus[]) {
  return [...statuses].sort(
    (status1, status2) => getKubernetesStatusSortValue(status1) - getKubernetesStatusSortValue(status2)
  )
}

describe('getKubernetesStatusSortValue', () => {
  it.each([
    { statuses: ['not-available', 'available'], expected: ['available', 'not-available'] },
    { statuses: ['unknown', 'not-ready', 'ready'], expected: ['ready', 'not-ready', 'unknown'] },
    {
      statuses: ['Failed', 'Provisioning', 'Unknown', 'Running'],
      expected: ['Running', 'Provisioning', 'Failed', 'Unknown'],
    },
    { statuses: ['cordoned', 'draining', 'schedulable'], expected: ['schedulable', 'draining', 'cordoned'] },
  ] as { statuses: KubernetesStatus[]; expected: KubernetesStatus[] }[])(
    'ranks $statuses from the best to the worst',
    ({ statuses, expected }) => {
      expect(sortStatuses(statuses)).toEqual(expected)
    }
  )

  it.each([
    { status: true, rankedAs: 'yes' },
    { status: false, rankedAs: 'no' },
  ] as const)('ranks $status as $rankedAs', ({ status, rankedAs }) => {
    expect(getKubernetesStatusSortValue(status)).toBe(getKubernetesStatusSortValue(rankedAs))
  })
})
