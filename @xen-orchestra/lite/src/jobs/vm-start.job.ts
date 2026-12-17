import { vmsArg } from '@/jobs/args.ts'
import { isVmOperationPending } from '@/libs/vm.ts'
import { VM_OPERATION } from '@/libs/xen-api/xen-api.enums.ts'
import { areAllVmsAllowingPowerStateAction } from '@/modules/vm/utils/vm.util.ts'
import { useXenApiStore } from '@/stores/xen-api.store.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useVmStartJob = defineJob('vm.start', [vmsArg], () => {
  const xapi = useXenApiStore().getXapi()
  const { t } = useI18n()

  return {
    run: vms => xapi.vm.start(vms.map(vm => vm.$ref)),
    validate: (isRunning, vms) => {
      if (vms.length === 0) {
        throw new JobError(t('job:vm-start:missing-vm'))
      }

      if (isRunning || vms.some(vm => isVmOperationPending(vm, VM_OPERATION.START))) {
        throw new JobRunningError(t('job:vm-start:in-progress'))
      }

      if (!areAllVmsAllowingPowerStateAction(vms, 'start')) {
        throw new JobError(t('job:vm-start:bad-power-state'))
      }
    },
  }
})
