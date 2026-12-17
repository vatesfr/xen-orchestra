import { xoVbdsArg } from '@/modules/vbd/jobs/xo-vbd-args.ts'
import { type FrontXoVbd, vbdFields } from '@/modules/vbd/remote-resources/use-xo-vbd-collection.ts'
import { xoOptionalVmArg } from '@/modules/vm/jobs/xo-vm-args.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { VM_POWER_STATE, type XoTask } from '@vates/types'
import { useI18n } from 'vue-i18n'

export const useXoVbdDisconnectJob = defineJob('vbd.disconnect', [xoVbdsArg, xoOptionalVmArg], () => {
  const { t } = useI18n()
  const { monitorTask } = useXoTaskUtils()
  const { requirePrivilege } = useJobPrivilegeRequirement()

  return {
    async run(vbds: FrontXoVbd[]) {
      const results = await Promise.allSettled(
        vbds.map(async vbd => {
          const { taskId } = await fetchPost<{ taskId: XoTask['id'] }>(`vbds/${vbd.id}/actions/disconnect`)
          await monitorTask(taskId)
        })
      )

      results.forEach((result, index) => {
        if (result.status === 'rejected') {
          console.error(`Failed to disconnect VBD ${vbds[index].id}:`, result.reason)
        }
      })

      return results
    },

    validate: (isRunning, vbds: FrontXoVbd[], vm: FrontXoVm | undefined) => {
      if (!vbds || vbds.length === 0) {
        throw new JobError(t('job:vbd-disconnect:missing-vbd'))
      }

      if (isRunning) {
        throw new JobRunningError(t('job:disconnect:in-progress'))
      }

      if (vbds.some(vbd => !vbd.attached)) {
        throw new JobError(t('job:vbd-disconnect:vbd-disconnected'))
      }

      if (!vm || vm.power_state !== VM_POWER_STATE.RUNNING) {
        throw new JobError(t('job:vm-not-running'))
      }

      if (!vm.managementAgentDetected || !vm.pvDriversDetected) {
        throw new JobError(t('vm-tools-missing'))
      }

      requirePrivilege({ resource: 'vbd', action: 'disconnect', objects: vbds, knownFields: vbdFields })
    },
  }
})
