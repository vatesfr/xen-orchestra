import { xoKubernetesClusterArg } from '@/modules/kubernetes/jobs/xo-kubernetes-cluster-args.ts'
import { editPayloadArg } from '@/modules/kubernetes/jobs/xo-kubernetes-cluster-edit-args.ts'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import {
  getClusterUpdates,
  isClusterDeleting,
  isClusterEditable,
} from '@/modules/kubernetes/utils/kubernetes-cluster.util.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { fetchPut } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export type KubernetesClusterEditPayload = {
  description: string
  control_plane_replicas: number
  worker_replicas: number
}

export const useXoKubernetesClusterEditJob = defineJob(
  'kubernetes-cluster.edit',
  [xoKubernetesClusterArg, editPayloadArg],
  () => {
    const { t } = useI18n()

    const { requireAdmin } = useJobPrivilegeRequirement()

    return {
      async run(cluster: XoKubernetesCluster, payload: KubernetesClusterEditPayload): Promise<void> {
        // One at a time: each replicas update locks the cluster, so updates sent together answer 409 Conflict
        for (const { endpoint, body } of getClusterUpdates(cluster, payload)) {
          await fetchPut(endpoint, body)
        }
      },

      // The payload is not validated: it is only set on submit, and canRun drives the edit button state before that
      validate(isRunning, cluster: XoKubernetesCluster | undefined) {
        if (isRunning) {
          throw new JobRunningError(t('job:edit:in-progress'))
        }

        if (!cluster) {
          throw new JobError(t('job:cluster-edit:missing-cluster'))
        }

        requireAdmin()

        if (isClusterDeleting(cluster)) {
          throw new JobError(t('cluster-being-deleted'))
        }

        if (!isClusterEditable(cluster)) {
          throw new JobError(t('cluster:bad-phase'))
        }
      },
    }
  }
)
