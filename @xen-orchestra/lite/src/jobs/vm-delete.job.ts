import { vmsArg } from '@/jobs/args.ts'
import { isVmOperationPending } from '@/libs/vm.ts'
import { VM_OPERATION } from '@/libs/xen-api/xen-api.enums.ts'
import { isVmDeletionBlocked } from '@/modules/vm/utils/vm.util.ts'
import { useXenApiStore } from '@/stores/xen-api.store.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useVmDeleteJob = defineJob('vm.delete', [vmsArg], () => {
  const xapi = useXenApiStore().getXapi()
  const { t } = useI18n()

  return {
    run: async vms => {
      const results = await Promise.allSettled(vms.map(vm => xapi.vm.delete(vm.$ref, { deleteDisks: true })))

      results.forEach((result, index) => {
        if (result.status === 'rejected') {
          console.error(`Failed to delete VM ${vms[index].name_label}:`, result.reason)
        }
      })

      return results
    },
    validate: (isRunning, vms) => {
      if (vms.length === 0) {
        throw new JobError(t('job:vm-delete:missing-vm'))
      }

      if (isRunning || vms.some(vm => isVmOperationPending(vm, VM_OPERATION.DESTROY))) {
        throw new JobRunningError(t('job:delete:in-progress'))
      }

      if (vms.some(vm => isVmDeletionBlocked(vm))) {
        throw new JobError(t('job:vm-delete:blocked-operation'))
      }
    },
  }
})
