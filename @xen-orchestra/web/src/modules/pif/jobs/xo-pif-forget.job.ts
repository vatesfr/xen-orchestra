import { xoPifsArg } from '@/modules/pif/jobs/xo-pif-args.ts'
import { type FrontXoPif, pifFields } from '@/modules/pif/remote-resources/use-xo-pif-collection.ts'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useXoPifForgetJob = defineJob('pif.forget', [xoPifsArg], () => {
  const { t } = useI18n()
  const { monitorTask } = useXoTaskUtils()
  const { requirePrivilege } = useJobPrivilegeRequirement()

  return {
    async run(pifs: FrontXoPif[]) {
      const results = await Promise.allSettled(
        pifs.map(async pif => {
          const { taskId } = await fetchPost<{ taskId: FrontXoTask['id'] }>(`pifs/${pif.id}/actions/forget`)

          await monitorTask(taskId)
        })
      )

      results.forEach((result, index) => {
        if (result.status === 'rejected') {
          console.error(`Failed to forget PIF ${pifs[index].device}:`, result.reason)
        }
      })

      return results
    },

    validate: (isRunning, pifs: FrontXoPif[]) => {
      if (!pifs || pifs.length === 0) {
        throw new JobError(t('job:pif-forget:missing-pif'))
      }

      if (isRunning) {
        throw new JobRunningError(t('job:pif-forget:in-progress'))
      }

      requirePrivilege({ resource: 'pif', action: 'forget', objects: pifs, knownFields: pifFields })

      if (pifs.some(pif => !pif.physical)) {
        throw new JobError(t('job:pif-forget:not-physical'))
      }

      if (pifs.some(pif => pif.management)) {
        throw new JobError(t('job:pif-forget:is-management-interface'))
      }
    },
  }
})
