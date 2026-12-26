import { xoHostArg } from '@/modules/host/jobs/xo-host-args.ts'
import { type XoHostBypassParams, xoHostBypassArg } from '@/modules/host/jobs/xo-host-bypass-args.ts'
import { type FrontXoHost, hostFields } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { isHostOperationPending } from '@/modules/host/utils/xo-host.util.ts'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { areVmsOperationPending } from '@/modules/vm/utils/xo-vm.util.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { catchBypassableRefusal } from '@/shared/utils/bypassable-refusal.util.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { HOST_ALLOWED_OPERATIONS, HOST_POWER_STATE, VM_OPERATIONS } from '@vates/types'
import { useI18n } from 'vue-i18n'

export const useXoHostSmartRebootJob = defineJob('host.smart-reboot', [xoHostArg, xoHostBypassArg], () => {
  const { t } = useI18n()
  const { monitorTask } = useXoTaskUtils()
  const { vmsByHost } = useXoVmCollection()
  const { requirePrivilege } = useJobPrivilegeRequirement()

  return {
    async run(host: FrontXoHost, bypassParams: XoHostBypassParams) {
      const { taskId } = await fetchPost<{ taskId: FrontXoTask['id'] }>(
        `hosts/${host.id}/actions/smart_reboot`,
        bypassParams
      )
      return catchBypassableRefusal(monitorTask(taskId))
    },

    validate: (isRunning, host: FrontXoHost | undefined) => {
      if (isRunning) {
        throw new JobRunningError(t('job:host-smart-reboot:in-progress'))
      }

      if (!host) {
        throw new JobError(t('job:host-smart-reboot:missing-host'))
      }

      const residentVms = vmsByHost.value.get(host.id) ?? []

      if (isHostOperationPending(host, HOST_ALLOWED_OPERATIONS.REBOOT)) {
        throw new JobRunningError(t('job:host-smart-reboot:in-progress'))
      }

      if (areVmsOperationPending(residentVms, VM_OPERATIONS.SUSPEND)) {
        throw new JobRunningError(t('job:host-smart-reboot:vm-suspend-in-progress'))
      }

      if (areVmsOperationPending(residentVms, VM_OPERATIONS.CLEAN_SHUTDOWN)) {
        throw new JobRunningError(t('job:host-smart-reboot:vm-clean-shutdown-in-progress'))
      }

      if (areVmsOperationPending(residentVms, VM_OPERATIONS.HARD_SHUTDOWN)) {
        throw new JobRunningError(t('job:host-smart-reboot:vm-hard-shutdown-in-progress'))
      }

      requirePrivilege({ resource: 'host', action: 'reboot:smart', objects: host, knownFields: hostFields })

      if (host.power_state !== HOST_POWER_STATE.RUNNING) {
        throw new JobError(t('job:host-smart-reboot:bad-power-state'))
      }
    },
  }
})
