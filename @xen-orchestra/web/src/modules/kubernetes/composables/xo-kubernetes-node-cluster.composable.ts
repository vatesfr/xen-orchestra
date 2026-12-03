import { useXoKubernetesNodeOperationLabel } from '@/modules/kubernetes/composables/xo-kubernetes-node-operation-label.composable.ts'
import { useXoKubernetesClusterCollection } from '@/modules/kubernetes/remote-resources/use-xo-kubernetes-cluster-collection.ts'
import type { XoKubernetesNode } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { nodeCurrentOperation } from '@/modules/kubernetes/utils/kubernetes-node.util.ts'
import { getKubernetesClusterRoute } from '@/modules/kubernetes/utils/kubernetes-routes.util.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'

export function useXoKubernetesNodeCluster(rawNode: MaybeRefOrGetter<XoKubernetesNode>) {
  const node = toComputed(rawNode)

  const { getClusterById } = useXoKubernetesClusterCollection()

  const cluster = computed(() => getClusterById(node.value.$cluster))

  const clusterRoute = computed(() => getKubernetesClusterRoute(node.value.$cluster))

  const clusterLabel = computed(() => cluster.value?.name ?? node.value.$cluster)

  const pendingOperation = computed(() => nodeCurrentOperation(node.value, cluster.value))

  const isChangingState = computed(() => pendingOperation.value !== undefined)

  const { getNodeOperationLabel } = useXoKubernetesNodeOperationLabel()

  const currentOperation = computed(() => getNodeOperationLabel(pendingOperation.value))

  return {
    cluster,
    clusterRoute,
    clusterLabel,
    isChangingState,
    currentOperation,
  }
}
