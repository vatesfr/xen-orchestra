import { vmsArg } from '@/jobs/args.ts'
import { hostArg } from '@/modules/host/jobs/host-args.ts'
import { useVmMigrationBlockerMessage } from '@/modules/vm/composables/vm-migration-blocker-message.composable.ts'
import { getVmMigrationBlocker } from '@/modules/vm/utils/vm.util.ts'
import { useXenApiStore } from '@/stores/xen-api.store.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useVmMigrateJob = defineJob('vm.migrate', [vmsArg, hostArg], () => {
  const xapi = useXenApiStore().getXapi()
  const { t } = useI18n()
  const { getMigrationBlockerMessage } = useVmMigrationBlockerMessage()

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

      const blockers = new Set(vms.map(vm => getVmMigrationBlocker(vm)))

      if (isRunning || blockers.has('in-progress')) {
        throw new JobRunningError(getMigrationBlockerMessage('in-progress'))
      }

      if (blockers.has('blocked-operation')) {
        throw new JobError(getMigrationBlockerMessage('blocked-operation'))
      }

      if (blockers.has('bad-power-state')) {
        throw new JobError(getMigrationBlockerMessage('bad-power-state'))
      }

      if (blockers.has('not-allowed')) {
        throw new JobError(getMigrationBlockerMessage('not-allowed'))
      }
    },
  }
})
