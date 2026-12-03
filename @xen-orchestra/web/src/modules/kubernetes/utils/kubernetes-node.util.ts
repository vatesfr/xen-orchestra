import type {
  KubernetesNodeOperation,
  KubernetesReadyStatus,
  KubernetesSchedulingStatus,
  XoKubernetesCluster,
  XoKubernetesNode,
} from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { clusterCurrentOperation } from '@/modules/kubernetes/utils/kubernetes-cluster.util.ts'
import { type IconName, objectIcon, type ObjectState } from '@core/icons'

export function isControlPlaneNode(node: XoKubernetesNode): boolean {
  return node.role === 'control-plane'
}

export function nodeReadyStatus(node: XoKubernetesNode): KubernetesReadyStatus {
  switch (node.status) {
    case 'Ready':
      return 'ready'
    case 'NotReady':
      return 'not-ready'
    default:
      return 'unknown'
  }
}

export function nodeSchedulingStatus(node: XoKubernetesNode): KubernetesSchedulingStatus {
  if (node.is_draining) {
    return 'draining'
  }

  if (node.is_cordon) {
    return 'cordoned'
  }

  return 'schedulable'
}

/**
 * Operation in progress on the node: its own drain first, then the cluster operations that affect its nodes
 */
export function nodeCurrentOperation(
  node: XoKubernetesNode,
  cluster: XoKubernetesCluster | undefined
): KubernetesNodeOperation | undefined {
  if (node.is_draining) {
    return 'draining'
  }

  if (cluster === undefined) {
    return undefined
  }

  const clusterOperation = clusterCurrentOperation(cluster)

  switch (clusterOperation) {
    case 'deleting':
    case 'upgrading':
    case 'scaling':
      return clusterOperation
    default:
      return undefined
  }
}

/**
 * Cordoned comes before paused reconciliation as it prevents scheduling
 */
export function nodeIconState(
  node: XoKubernetesNode,
  cluster: XoKubernetesCluster | undefined
): ObjectState<'kubernetes-node'> | undefined {
  if (nodeCurrentOperation(node, cluster) !== undefined) {
    return 'busy'
  }

  if (nodeSchedulingStatus(node) !== 'schedulable') {
    return 'cordoned'
  }

  if (node.is_reconciliation_paused) {
    return 'paused'
  }

  return undefined
}

export function getKubernetesNodeIcon(node: XoKubernetesNode, cluster: XoKubernetesCluster | undefined): IconName {
  const state = nodeIconState(node, cluster)

  return state === undefined ? 'object:kubernetes-node' : objectIcon('kubernetes-node', state)
}
