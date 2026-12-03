import type {
  KubernetesNodeOperation,
  XoKubernetesCluster,
  XoKubernetesNode,
} from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { nodeCurrentOperation } from '@/modules/kubernetes/utils/kubernetes-node.util.ts'
import { useOperationInProgressLabel } from '@/shared/composables/operation-in-progress-label.composable.ts'
import { useI18n } from 'vue-i18n'

export function useXoKubernetesNodeOperationLabel() {
  const { t } = useI18n()

  const getNodeOperationLabel = useOperationInProgressLabel(
    () =>
      ({
        draining: t('draining'),
        deleting: t('deleting'),
        upgrading: t('upgrading'),
        scaling: t('scaling'),
      }) satisfies Record<KubernetesNodeOperation, string>
  )

  const getNodeIconTooltip = (node: XoKubernetesNode, cluster: XoKubernetesCluster | undefined) =>
    getNodeOperationLabel(nodeCurrentOperation(node, cluster))

  return { getNodeOperationLabel, getNodeIconTooltip }
}
