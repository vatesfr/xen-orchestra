import { vmsArg } from '@/jobs/args.ts'
import { isVmOperationPending } from '@/libs/vm.ts'
import { VM_OPERATION } from '@/libs/xen-api/xen-api.enums.ts'
import { areAllVmsAllowingPowerStateAction, isVmOperationBlocked } from '@/modules/vm/utils/vm.util.ts'
import { useXenApiStore } from '@/stores/xen-api.store.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useVmRebootJob = defineJob('vm.reboot', [vmsArg], () => {
  const xapi = useXenApiStore().getXapi()
  const { t } = useI18n()

  return {
    run: vms => xapi.vm.reboot(vms.map(vm => vm.$ref)),
    validate: (isRunning, vms) => {
      if (vms.length === 0) {
        throw new JobError(t('job:vm-reboot:missing-vm'))
      }

      if (isRunning || vms.some(vm => isVmOperationPending(vm, VM_OPERATION.CLEAN_REBOOT))) {
        throw new JobRunningError(t('job:vm-reboot:in-progress'))
      }

      if (!areAllVmsAllowingPowerStateAction(vms, 'reboot')) {
        throw new JobError(t('job:vm-reboot:bad-power-state'))
      }

      if (vms.some(vm => isVmOperationBlocked(vm, VM_OPERATION.CLEAN_REBOOT))) {
        throw new JobError(t('job:vm-reboot:blocked-operation'))
      }
    },
  }
})
