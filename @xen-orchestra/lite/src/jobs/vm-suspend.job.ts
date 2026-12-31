import { vmsArg } from '@/jobs/args.ts'
import { isVmOperationPending } from '@/libs/vm.ts'
import { VM_OPERATION } from '@/libs/xen-api/xen-api.enums.ts'
import { areAllVmsAllowingPowerStateAction, isVmOperationBlocked } from '@/modules/vm/utils/vm.util.ts'
import { useXenApiStore } from '@/stores/xen-api.store.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useVmSuspendJob = defineJob('vm.suspend', [vmsArg], () => {
  const xapi = useXenApiStore().getXapi()
  const { t } = useI18n()

  return {
    run: vms => xapi.vm.suspend(vms.map(vm => vm.$ref)),
    validate: (isRunning, vms) => {
      if (vms.length === 0) {
        throw new JobError(t('job:vm-suspend:missing-vm'))
      }

      if (isRunning || vms.some(vm => isVmOperationPending(vm, VM_OPERATION.SUSPEND))) {
        throw new JobRunningError(t('job:vm-suspend:in-progress'))
      }

      if (!areAllVmsAllowingPowerStateAction(vms, 'suspend')) {
        throw new JobError(t('job:vm-suspend:bad-power-state'))
      }

      if (vms.some(vm => isVmOperationBlocked(vm, VM_OPERATION.SUSPEND))) {
        throw new JobError(t('job:vm-suspend:blocked-operation'))
      }
    },
  }
})
