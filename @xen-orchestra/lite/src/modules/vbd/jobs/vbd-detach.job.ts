import { vbdsArg } from '@/modules/vbd/jobs/vbd-args.ts'
import { useXenApiStore } from '@/stores/xen-api.store.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useVbdDetachJob = defineJob('vbd.detach', [vbdsArg], () => {
  const { t } = useI18n()
  const xapi = useXenApiStore().getXapi()

  return {
    run: vbds => xapi.vbd.delete(vbds.map(vbd => vbd.$ref)),

    validate: (isRunning, vbds) => {
      if (vbds.length === 0) {
        throw new JobError(t('job:vbd-delete:missing-vbd'))
      }

      if (isRunning) {
        throw new JobRunningError(t('job:delete:in-progress'))
      }

      if (vbds.some(vbd => vbd.currently_attached)) {
        throw new JobError(t('vdi-in-use'))
      }
    },
  }
})
