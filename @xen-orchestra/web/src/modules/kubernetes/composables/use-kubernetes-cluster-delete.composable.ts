import { useXoKubernetesClusterDeleteJob } from '@/modules/kubernetes/jobs/xo-kubernetes-cluster-delete.job.ts'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { useDeleteModal } from '@core/composables/modals/use-delete-modal.ts'
import { useRedirectAfterDelete } from '@core/composables/redirect-after-delete.composable.ts'
import { useUnselectAfterDelete } from '@core/composables/unselect-after-delete.composable.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import type { MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

export function useKubernetesClusterDelete(rawClusters: MaybeRefOrGetter<XoKubernetesCluster[]>) {
  const clusters = toComputed(rawClusters)

  const { t } = useI18n()

  const { unselectIfDeleted } = useUnselectAfterDelete()

  const route = useRoute<'/kubernetes/cluster/[id]'>()

  const { redirectIfOnObjectPage } = useRedirectAfterDelete({
    isOnObjectPage: () => clusters.value.some(cluster => cluster.id === route.params.id),
    redirectTo: { name: '/kubernetes/(kubernetes)/clusters' },
  })

  const {
    run,
    canRun: canDeleteClusters,
    isRunning: isDeletingClusters,
    errorMessage: deleteClustersErrorMessage,
    isRestricted: isDeleteClustersRestricted,
  } = useXoKubernetesClusterDeleteJob(clusters)

  function runDelete() {
    const clusterIds = clusters.value.map(cluster => cluster.id)

    run({
      detached: true,
      onSuccess: async results => {
        unselectIfDeleted(clusterIds, results)

        await redirectIfOnObjectPage(results)
      },
    })
  }

  const { open } = useDeleteModal()

  function deleteClusters() {
    const count = clusters.value.length

    return open({
      props: {
        subject: t('n-clusters', { n: count }),
        description: t('cluster-delete-warning', { n: count }),
        confirmLabel: count === 1 ? t('action:delete') : t('action:delete-n-clusters', { n: count }),
      },
      events: {
        onConfirm: runDelete,
      },
    })
  }

  return {
    deleteClusters,
    canDeleteClusters,
    isDeletingClusters,
    deleteClustersErrorMessage,
    isDeleteClustersRestricted,
  }
}
