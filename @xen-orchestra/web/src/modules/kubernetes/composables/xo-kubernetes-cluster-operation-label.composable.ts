import type { KubernetesClusterOperation, XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { clusterCurrentOperation } from '@/modules/kubernetes/utils/kubernetes-cluster.util.ts'
import { useOperationInProgressLabel } from '@/shared/composables/operation-in-progress-label.composable.ts'
import { useI18n } from 'vue-i18n'

export function useXoKubernetesClusterOperationLabel() {
  const { t } = useI18n()

  const getClusterOperationLabel = useOperationInProgressLabel(
    () =>
      ({
        deleting: t('deleting'),
        upgrading: t('upgrading'),
        scaling: t('scaling'),
        updating: t('updating'),
        provisioning: t('provisioning'),
      }) satisfies Record<KubernetesClusterOperation, string>
  )

  const getClusterIconTooltip = (cluster: XoKubernetesCluster | undefined) => {
    if (cluster === undefined) {
      return ''
    }

    return getClusterOperationLabel(clusterCurrentOperation(cluster))
  }

  return { getClusterOperationLabel, getClusterIconTooltip }
}
