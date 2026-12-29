import { type FrontXoHost, hostFields } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { useVdfPlacementOverride } from '@/modules/vdf/composables/vdf-placement.composable.ts'
import { xoVmHostArg, xoVmsArg } from '@/modules/vm/jobs/xo-vm-args.ts'
import { type FrontXoVm, vmFields } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { areVmsOperationPending, notAllVmsAllowingOperation } from '@/modules/vm/utils/xo-vm.util.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { VM_OPERATIONS, VM_POWER_STATE, type XoTask } from '@vates/types'
import { useI18n } from 'vue-i18n'

export const useXoVmStartOnJob = defineJob('vm.start-on', [xoVmsArg, xoVmHostArg], () => {
  const { t } = useI18n()
  const { monitorTask } = useXoTaskUtils()
  const { requirePrivilege } = useJobPrivilegeRequirement()
  const { placeWithOverride } = useVdfPlacementOverride()

  return {
    async run(vms: FrontXoVm[], host: FrontXoHost | undefined) {
      const hostId = host?.id
      const results = await Promise.allSettled(
        vms.map(async vm => {
          const vmId = vm.id
          const { taskId } = await placeWithOverride(
            { operation: 'start', vmId, hostId: vm.power_state === VM_POWER_STATE.SUSPENDED ? undefined : hostId },
            bypassFirewallCheck =>
              fetchPost<{ taskId: XoTask['id'] }>(`vms/${vmId}/actions/start`, {
                hostId,
                ...(bypassFirewallCheck ? { bypassFirewallCheck } : {}),
              })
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

    validate: (isRunning, vms: FrontXoVm[], host: FrontXoHost | undefined) => {
      if (isRunning) {
        throw new JobRunningError(t('job:vm-start-on:in-progress'))
      }

      if (!vms || vms.length === 0) {
        throw new JobError(t('job:vm-start-on:missing-vm'))
      }

      if (areVmsOperationPending(vms, VM_OPERATIONS.START_ON)) {
        throw new JobRunningError(t('job:vm-start-on:in-progress'))
      }

      requirePrivilege({ resource: 'vm', action: 'start', objects: vms, knownFields: vmFields })

      if (!host) {
        throw new JobError(t('job:vm-start-on:missing-host'))
      }

      requirePrivilege({ resource: 'host', action: 'allow-vm', objects: host, knownFields: hostFields })

      if (notAllVmsAllowingOperation(vms, VM_OPERATIONS.START_ON)) {
        throw new JobError(t('job:vm-start-on:bad-power-state'))
      }
    },
  }
})
