import { useXoKubernetesClusterOperationLabel } from '@/modules/kubernetes/composables/xo-kubernetes-cluster-operation-label.composable.ts'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { clusterCurrentOperation } from '@/modules/kubernetes/utils/kubernetes-cluster.util.ts'
import { formatDate } from '@core/utils/time.util.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export function useXoKubernetesClusterUtils(rawCluster: MaybeRefOrGetter<XoKubernetesCluster>) {
  const { t } = useI18n()

  const cluster = toComputed(rawCluster)

  // A `Date`, not the string: `parseDateTime` only reads `…T00:00:00[.000]Z` and CAPI may send nanoseconds or an offset
  const createdAtFormatted = computed(() =>
    cluster.value.created_at ? formatDate(new Date(cluster.value.created_at)) : t('unknown')
  )

  const isControlPlaneInitialized = computed(() => (cluster.value.is_control_plane_initialized ? 'yes' : 'no'))

  const isInfrastructureProvisioned = computed(() => (cluster.value.is_infrastructure_provisioned ? 'yes' : 'no'))

  const pendingOperation = computed(() => clusterCurrentOperation(cluster.value))

  const isChangingState = computed(() => pendingOperation.value !== undefined)

  const { getClusterOperationLabel } = useXoKubernetesClusterOperationLabel()

  const currentOperation = computed(() => getClusterOperationLabel(pendingOperation.value))

  return {
    createdAtFormatted,
    isControlPlaneInitialized,
    isInfrastructureProvisioned,
    isChangingState,
    currentOperation,
  }
}
