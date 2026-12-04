import { vmsArg } from '@/jobs/args.ts'
import { isVmOperationPending } from '@/libs/vm.ts'
import { VM_POWER_STATE } from '@/libs/xen-api/xen-api.enums.ts'
import { hostArg } from '@/modules/host/jobs/host-args.ts'
import { isVmMigratable, isVmMigrationBlocked, MIGRATION_OPERATIONS } from '@/modules/vm/utils/vm.util.ts'
import { useXenApiStore } from '@/stores/xen-api.store.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useVmMigrateJob = defineJob('vm.migrate', [vmsArg, hostArg], () => {
  const xapi = useXenApiStore().getXapi()
  const { t } = useI18n()

  return {
    run: (vms, host) => {
      if (host === undefined) {
        throw new JobError(t('job:vm-migrate:missing-host'))
      }

      return xapi.vm.migrate(
        vms.map(vm => vm.$ref),
        host.$ref
      )
    },
    validate: (isRunning, vms) => {
      if (vms.length === 0) {
        throw new JobError(t('job:vm-migrate:missing-vm'))
      }

      if (isRunning || vms.some(vm => isVmOperationPending(vm, MIGRATION_OPERATIONS))) {
        throw new JobRunningError(t('job:vm-migrate:in-progress'))
      }

      if (vms.some(vm => isVmMigrationBlocked(vm))) {
        throw new JobError(t('job:vm-migrate:blocked-operation'))
      }

      if (!vms.every(vm => vm.power_state === VM_POWER_STATE.RUNNING)) {
        throw new JobError(t('job:vm-migrate:bad-power-state'))
      }

      if (!vms.every(vm => isVmMigratable(vm))) {
        throw new JobError(t('job:vm-migrate:not-allowed'))
      }
    },
  }
})
