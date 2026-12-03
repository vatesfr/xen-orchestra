import { useXoKubernetesClusterOperationLabel } from '@/modules/kubernetes/composables/xo-kubernetes-cluster-operation-label.composable.ts'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { t } from '@/test/i18n.ts'
import { mountComposable } from '@/test/mount-composable.ts'

const settledNodesStatus: XoKubernetesCluster['control_plane_status'] = {
  available_replicas: 1,
  desired_replicas: 1,
  ready_replicas: 1,
  up_to_date_replicas: 1,
  replicas: 1,
  versions: [],
}

function mountClusterOperationLabel() {
  return mountComposable(() => useXoKubernetesClusterOperationLabel()).wrapper.vm
}

describe('getClusterOperationLabel', () => {
  it('maps a cluster operation to its in-progress label', () => {
    expect(mountClusterOperationLabel().getClusterOperationLabel('upgrading')).toBe(
      t('operation-in-progress', { operation: t('upgrading') })
    )
  })

  it('returns an empty label when no operation is in progress', () => {
    expect(mountClusterOperationLabel().getClusterOperationLabel(undefined)).toBe('')
  })
})

describe('getClusterIconTooltip', () => {
  it('shows the operation in progress on the cluster', () => {
    const cluster = createKubernetesCluster({ phase: 'Deleting' })

    expect(mountClusterOperationLabel().getClusterIconTooltip(cluster)).toBe(
      t('operation-in-progress', { operation: t('deleting') })
    )
  })

  it('returns an empty tooltip when no operation is in progress', () => {
    const cluster = createKubernetesCluster({
      control_plane_status: settledNodesStatus,
      worker_status: settledNodesStatus,
    })

    expect(mountClusterOperationLabel().getClusterIconTooltip(cluster)).toBe('')
  })

  it('returns an empty tooltip when no cluster is provided', () => {
    expect(mountClusterOperationLabel().getClusterIconTooltip(undefined)).toBe('')
  })
})
