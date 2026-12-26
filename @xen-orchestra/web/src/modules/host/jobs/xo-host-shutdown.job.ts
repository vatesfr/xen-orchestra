import { xoHostArg } from '@/modules/host/jobs/xo-host-args.ts'
import { xoHostBooleanArg } from '@/modules/host/jobs/xo-host-boolean-args.ts'
import { type XoHostBypassParams, xoHostBypassArg } from '@/modules/host/jobs/xo-host-bypass-args.ts'
import { type FrontXoHost, hostFields } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { isHostOperationPending } from '@/modules/host/utils/xo-host.util.ts'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { catchBypassableRefusal } from '@/shared/utils/bypassable-refusal.util.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { HOST_ALLOWED_OPERATIONS, HOST_POWER_STATE } from '@vates/types'
import { useI18n } from 'vue-i18n'

export const useXoHostShutdownJob = defineJob('host.shutdown', [xoHostArg, xoHostBooleanArg, xoHostBypassArg], () => {
  const { t } = useI18n()
  const { monitorTask } = useXoTaskUtils()
  const { requirePrivilege } = useJobPrivilegeRequirement()

  return {
    async run(host: FrontXoHost, isEmergencyShutdown: boolean, bypassParams: XoHostBypassParams) {
      const action = isEmergencyShutdown ? 'emergency_shutdown' : 'clean_shutdown'
      const { taskId } = await fetchPost<{ taskId: FrontXoTask['id'] }>(
        `hosts/${host.id}/actions/${action}`,
        isEmergencyShutdown ? undefined : bypassParams
      )
      return catchBypassableRefusal(monitorTask(taskId))
    },

    validate: (isRunning, host: FrontXoHost | undefined, isEmergencyShutdown: boolean | undefined) => {
      if (isRunning) {
        throw new JobRunningError(t('job:host-shutdown:in-progress'))
      }

      if (!host) {
        throw new JobError(t('job:host-shutdown:missing-host'))
      }

      if (isHostOperationPending(host, HOST_ALLOWED_OPERATIONS.SHUTDOWN)) {
        throw new JobRunningError(t('job:host-shutdown:in-progress'))
      }

      requirePrivilege({
        resource: 'host',
        action: isEmergencyShutdown ? 'shutdown:emergency' : 'shutdown:clean',
        objects: host,
        knownFields: hostFields,
      })

      if (host.power_state !== HOST_POWER_STATE.RUNNING) {
        throw new JobError(t('job:host-shutdown:bad-power-state'))
      }
    },
  }
})
