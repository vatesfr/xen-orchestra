import { vifsArg } from '@/modules/vif/jobs/vif-args.ts'
import { useXenApiStore } from '@/stores/xen-api.store.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useVifDeleteJob = defineJob('vif.delete', [vifsArg], () => {
  const xapi = useXenApiStore().getXapi()
  const { t } = useI18n()

  return {
    async run(vifs) {
      const results = await Promise.allSettled(vifs.map(vif => xapi.vif.delete(vif.$ref)))

      results.forEach((result, index) => {
        if (result.status === 'rejected') {
          console.error(`Failed to delete VIF ${vifs[index].uuid}:`, result.reason)
        }
      })

      return results
    },

    validate: (isRunning, vifs) => {
      if (vifs.length === 0) {
        throw new JobError(t('job:vif-delete:missing-vif'))
      }

      if (isRunning) {
        throw new JobRunningError(t('job:delete:in-progress'))
      }

      if (vifs.some(vif => vif.currently_attached)) {
        throw new JobError(t('vif-connected'))
      }
    },
  }
})
