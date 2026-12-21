import { xoKubernetesNodeArg } from '@/modules/kubernetes/jobs/xo-kubernetes-node-args.ts'
import type { XoKubernetesNode } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useXoKubernetesNodeCordonJob = defineJob('kubernetes-node.cordon', [xoKubernetesNodeArg], () => {
  const { t } = useI18n()

  const { requireAdmin } = useJobPrivilegeRequirement()

  return {
    async run(node: XoKubernetesNode) {
      await fetchPost(`kubernetes/clusters/${node.$cluster}/nodes/${node.id}/cordon`)
    },

    validate(isRunning, node: XoKubernetesNode | undefined) {
      if (!node) {
        throw new JobError(t('job:node-cordon:missing-node'))
      }

      if (isRunning) {
        throw new JobRunningError(t('job:node-cordon:in-progress'))
      }

      requireAdmin()

      if (node.node_name === undefined) {
        throw new JobError(t('job:node-cordon:not-registered'))
      }

      if (node.is_cordon) {
        throw new JobError(t('job:node-cordon:already-cordoned'))
      }
    },
  }
})
