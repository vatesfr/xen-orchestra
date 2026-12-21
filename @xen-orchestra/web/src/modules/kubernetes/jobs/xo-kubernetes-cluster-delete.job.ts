import { xoKubernetesClustersArg } from '@/modules/kubernetes/jobs/xo-kubernetes-cluster-args.ts'
import { kubernetesClusterFields } from '@/modules/kubernetes/remote-resources/use-xo-kubernetes-cluster-collection.ts'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { isClusterDeletable, isClusterDeleting } from '@/modules/kubernetes/utils/kubernetes-cluster.util.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { fetchDelete } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useXoKubernetesClusterDeleteJob = defineJob('kubernetes-cluster.delete', [xoKubernetesClustersArg], () => {
  const { t } = useI18n()

  const { requirePrivilege } = useJobPrivilegeRequirement()

  return {
    async run(clusters: XoKubernetesCluster[]) {
      const results = await Promise.allSettled(
        clusters.map(cluster => fetchDelete(`kubernetes/clusters/${cluster.id}`))
      )

      results.forEach((result, index) => {
        if (result.status === 'rejected') {
          console.error(`Failed to delete cluster ${clusters[index]?.name}:`, result.reason)
        }
      })

      return results
    },

    validate(isRunning, clusters: XoKubernetesCluster[] | undefined) {
      if (!clusters || clusters.length === 0) {
        throw new JobError(t('job:cluster-delete:missing-cluster'))
      }

      if (isRunning) {
        throw new JobRunningError(t('job:delete:in-progress'))
      }

      requirePrivilege({
        resource: 'kubernetes-cluster',
        action: 'delete',
        objects: clusters,
        knownFields: kubernetesClusterFields,
      })

      if (clusters.some(cluster => isClusterDeleting(cluster))) {
        throw new JobError(t('cluster-being-deleted'))
      }

      if (clusters.some(cluster => cluster.is_upgrading)) {
        throw new JobError(t('cluster-being-upgraded'))
      }

      if (!clusters.every(cluster => isClusterDeletable(cluster))) {
        throw new JobError(t('cluster:bad-phase'))
      }
    },
  }
})
