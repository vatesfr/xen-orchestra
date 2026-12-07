import { useXoKubernetesClusterUtils } from '@/modules/kubernetes/composables/xo-kubernetes-cluster-utils.composable.ts'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { t } from '@/test/i18n.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { formatDate } from '@core/utils/time.util.ts'

function mountClusterUtils(overrides: Partial<XoKubernetesCluster> = {}) {
  return mountComposable(() => useXoKubernetesClusterUtils(createKubernetesCluster(overrides))).wrapper.vm
}

describe('createdAtFormatted', () => {
  it('returns the "unknown" label when there is no creation date', () => {
    expect(mountClusterUtils({ created_at: '' }).createdAtFormatted).toBe(t('unknown'))
  })

  it('formats the creation date with formatDate', () => {
    const createdAt = '2024-01-15T10:00:00.000Z'

    expect(mountClusterUtils({ created_at: createdAt }).createdAtFormatted).toBe(formatDate(new Date(createdAt)))
  })

  it('formats a creation date with nanoseconds and an offset', () => {
    const createdAt = '2024-01-15T10:00:00.123456789+02:00'

    expect(mountClusterUtils({ created_at: createdAt }).createdAtFormatted).toBe(formatDate(new Date(createdAt)))
  })
})
