import { useXoKubernetesNodeOperationLabel } from '@/modules/kubernetes/composables/xo-kubernetes-node-operation-label.composable.ts'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { createKubernetesNode } from '@/test/create-kubernetes-node.ts'
import { t } from '@/test/i18n.ts'
import { mountComposable } from '@/test/mount-composable.ts'

function mountNodeOperationLabel() {
  return mountComposable(() => useXoKubernetesNodeOperationLabel()).wrapper.vm
}

describe('getNodeOperationLabel', () => {
  it('maps a node operation to its in-progress label', () => {
    expect(mountNodeOperationLabel().getNodeOperationLabel('draining')).toBe(
      t('operation-in-progress', { operation: t('draining') })
    )
  })

  it('returns an empty label when no operation is in progress', () => {
    expect(mountNodeOperationLabel().getNodeOperationLabel(undefined)).toBe('')
  })
})

describe('getNodeIconTooltip', () => {
  it('shows the drain in progress on the node', () => {
    const node = createKubernetesNode({ is_draining: true })

    expect(mountNodeOperationLabel().getNodeIconTooltip(node, undefined)).toBe(
      t('operation-in-progress', { operation: t('draining') })
    )
  })

  it('shows the cluster operation that affects the node', () => {
    const cluster = createKubernetesCluster({ is_upgrading: true })

    expect(mountNodeOperationLabel().getNodeIconTooltip(createKubernetesNode(), cluster)).toBe(
      t('operation-in-progress', { operation: t('upgrading') })
    )
  })

  it('returns an empty tooltip when no operation is in progress', () => {
    expect(mountNodeOperationLabel().getNodeIconTooltip(createKubernetesNode(), undefined)).toBe('')
  })
})
