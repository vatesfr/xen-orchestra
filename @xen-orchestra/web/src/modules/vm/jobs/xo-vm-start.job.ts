import { useVdfPlacementOverride } from '@/modules/vdf/composables/vdf-placement.composable.ts'
import { xoVmsArg } from '@/modules/vm/jobs/xo-vm-args.ts'
import { type FrontXoVm, vmFields } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { areVmsOperationPending, notAllVmsAllowingOperation } from '@/modules/vm/utils/xo-vm.util.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { VM_OPERATIONS, type XoTask } from '@vates/types'
import { useI18n } from 'vue-i18n'

export const useXoVmStartJob = defineJob('vm.start', [xoVmsArg], () => {
  const { t } = useI18n()
  const { monitorTask } = useXoTaskUtils()
  const { requirePrivilege } = useJobPrivilegeRequirement()
  const { placeWithOverride } = useVdfPlacementOverride()

  return {
    async run(vms: FrontXoVm[]) {
      const results = await Promise.allSettled(
        vms.map(async vm => {
          const vmId = vm.id
          const { taskId } = await placeWithOverride({ operation: 'start', vmId }, bypassFirewallCheck =>
            fetchPost<{ taskId: XoTask['id'] }>(
              `vms/${vmId}/actions/start`,
              bypassFirewallCheck ? { bypassFirewallCheck } : undefined
            )
          )
          await monitorTask(taskId)
        })
      )

      results.forEach((result, index) => {
        if (result.status === 'rejected') {
          console.error(`Failed to start VM ${vms[index].name_label}:`, result.reason)
        }
      })

      return results
    },

    validate(isRunning, vms?: FrontXoVm[]) {
      if (isRunning) {
        throw new JobRunningError(t('job:vm-start:in-progress'))
      }

      if (!vms || vms.length === 0) {
        throw new JobError(t('job:vm-start:missing-vm'))
      }

      if (areVmsOperationPending(vms, VM_OPERATIONS.START)) {
        throw new JobRunningError(t('job:vm-start:in-progress'))
      }

      requirePrivilege({ resource: 'vm', action: 'start', objects: vms, knownFields: vmFields })

      if (notAllVmsAllowingOperation(vms, VM_OPERATIONS.START)) {
        throw new JobError(t('job:vm-start:bad-power-state'))
      }
    },
  }
})
