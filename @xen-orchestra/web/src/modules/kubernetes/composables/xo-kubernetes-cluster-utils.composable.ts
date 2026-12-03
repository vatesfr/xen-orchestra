import { useXoKubernetesClusterOperationLabel } from '@/modules/kubernetes/composables/xo-kubernetes-cluster-operation-label.composable.ts'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { clusterCurrentOperation } from '@/modules/kubernetes/utils/kubernetes-cluster.util.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export function useXoKubernetesClusterUtils(rawCluster: MaybeRefOrGetter<XoKubernetesCluster>) {
  const { d, t } = useI18n()

  const cluster = toComputed(rawCluster)

  const createdAtDate = computed(() => (cluster.value.created_at ? new Date(cluster.value.created_at) : undefined))

  const createdAtFormatted = computed(() => {
    if (createdAtDate.value === undefined) {
      return t('unknown')
    }

    return d(createdAtDate.value, { dateStyle: 'long' })
  })

  const createdAtTooltip = computed(() => {
    if (createdAtDate.value === undefined) {
      return t('unknown')
    }

    return d(createdAtDate.value, { dateStyle: 'long', timeStyle: 'medium' })
  })

  const isControlPlaneInitialized = computed(() => (cluster.value.is_control_plane_initialized ? 'yes' : 'no'))

  const isInfrastructureProvisioned = computed(() => (cluster.value.is_infrastructure_provisioned ? 'yes' : 'no'))

  const pendingOperation = computed(() => clusterCurrentOperation(cluster.value))

  const isChangingState = computed(() => pendingOperation.value !== undefined)

  const { getClusterOperationLabel } = useXoKubernetesClusterOperationLabel()

  const currentOperation = computed(() => getClusterOperationLabel(pendingOperation.value))

  return {
    createdAtFormatted,
    createdAtTooltip,
    isControlPlaneInitialized,
    isInfrastructureProvisioned,
    isChangingState,
    currentOperation,
  }
}
