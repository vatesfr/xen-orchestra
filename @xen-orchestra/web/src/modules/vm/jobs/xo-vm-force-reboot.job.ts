import { xoVmsArg } from '@/modules/vm/jobs/xo-vm-args.ts'
import { type FrontXoVm, vmFields } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { areVmsOperationPending, notAllVmsAllowingOperation } from '@/modules/vm/utils/xo-vm.util.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { VM_OPERATIONS, type XoTask } from '@vates/types'
import { useI18n } from 'vue-i18n'

export const useXoVmForceRebootJob = defineJob('vm.force-reboot', [xoVmsArg], () => {
  const { t } = useI18n()
  const { monitorTask } = useXoTaskUtils()
  const { requirePrivilege } = useJobPrivilegeRequirement()

  return {
    async run(vms: FrontXoVm[]) {
      const results = await Promise.allSettled(
        vms.map(async vm => {
          const { taskId } = await fetchPost<{ taskId: XoTask['id'] }>(`vms/${vm.id}/actions/hard_reboot`)
          await monitorTask(taskId)
        })
      )

      results.forEach((result, index) => {
        if (result.status === 'rejected') {
          console.error(`Failed to hard reboot VM ${vms[index].name_label}:`, result.reason)
        }
      })

      return results
    },

    validate: (isRunning, vms: FrontXoVm[]) => {
      if (isRunning) {
        throw new JobRunningError(t('job:vm-force-reboot:in-progress'))
      }

      if (!vms || vms.length === 0) {
        throw new JobError(t('job:vm-force-reboot:missing-vm'))
      }

      if (areVmsOperationPending(vms, VM_OPERATIONS.HARD_REBOOT)) {
        throw new JobRunningError(t('job:vm-force-reboot:in-progress'))
      }

      requirePrivilege({ resource: 'vm', action: 'reboot:hard', objects: vms, knownFields: vmFields })

      if (notAllVmsAllowingOperation(vms, VM_OPERATIONS.HARD_REBOOT)) {
        throw new JobError(t('job:vm-force-reboot:bad-power-state'))
      }

      if (vms.some(vm => vm.blockedOperations.hard_reboot)) {
        throw new JobError(t('job:vm-force-reboot:blocked-operation'))
      }
    },
  }
})
