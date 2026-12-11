import { xoVifsArg } from '@/modules/vif/jobs/xo-vif-args.ts'
import { type FrontXoVif, vifFields } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { fetchDelete } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useXoVifDeleteJob = defineJob('vif.delete', [xoVifsArg], () => {
  const { t } = useI18n()
  const { requirePrivilege } = useJobPrivilegeRequirement()

  return {
    async run(vifs: FrontXoVif[]) {
      const results = await Promise.allSettled(
        vifs.map(async vif => {
          return await fetchDelete(`vifs/${vif.id}`)
        })
      )

      results.forEach((result, index) => {
        if (result.status === 'rejected') {
          console.error(`Failed to delete VIF ${vifs[index].id}:`, result.reason)
        }
      })

      return results
    },

    validate: (isRunning, vifs: FrontXoVif[]) => {
      if (!vifs || vifs.length === 0) {
        throw new JobError(t('job:vif-delete:missing-vif'))
      }

      if (isRunning) {
        throw new JobRunningError(t('job:delete:in-progress'))
      }

      if (vifs.some(vif => vif.attached)) {
        throw new JobError(t('job:vif-delete:blocked-operation'))
      }

      requirePrivilege({ resource: 'vif', action: 'delete', objects: vifs, knownFields: vifFields })
    },
  }
})
