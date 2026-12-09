import { xoPbdsArg } from '@/modules/pbd/jobs/xo-pbd-args.ts'
import { type FrontXoPbd, pbdFields } from '@/modules/pbd/remote-resources/use-xo-pbd-collection.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import type { XoTask } from '@vates/types'
import { useI18n } from 'vue-i18n'

export const useXoPbdUnplugJob = defineJob('pbd.unplug', [xoPbdsArg], () => {
  const { t } = useI18n()
  const { monitorTask } = useXoTaskUtils()
  const { requirePrivilege } = useJobPrivilegeRequirement()

  return {
    async run(pbds: FrontXoPbd[]) {
      const results = await Promise.allSettled(
        pbds.map(async pbd => {
          const { taskId } = await fetchPost<{ taskId: XoTask['id'] }>(`pbds/${pbd.id}/actions/unplug`)
          await monitorTask(taskId)
        })
      )

      results.forEach((result, index) => {
        if (result.status === 'rejected') {
          console.error(`Failed to unplug PBD ${pbds[index].id}:`, result.reason)
        }
      })
    },

    validate: (isRunning, pbds: FrontXoPbd[] | undefined) => {
      if (!pbds || pbds.length === 0) {
        throw new JobError(t('job:pbd-unplug:missing-pbd'))
      }

      if (isRunning) {
        throw new JobRunningError(t('job:disconnect:in-progress'))
      }

      if (pbds.some(pbd => !pbd.attached)) {
        throw new JobError(t('job:pbd-unplug:pbd-disconnected'))
      }

      requirePrivilege({ resource: 'pbd', action: 'unplug', objects: pbds, knownFields: pbdFields })
    },
  }
})
