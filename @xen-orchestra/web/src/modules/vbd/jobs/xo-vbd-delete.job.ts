import { xoVbdsArg } from '@/modules/vbd/jobs/xo-vbd-args.ts'
import { type FrontXoVbd, vbdFields } from '@/modules/vbd/remote-resources/use-xo-vbd-collection.ts'
import { xoOptionalVmArg } from '@/modules/vm/jobs/xo-vm-args.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { fetchDelete } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useXoVbdDeleteJob = defineJob('vbd.delete', [xoVbdsArg, xoOptionalVmArg], () => {
  const { t } = useI18n()
  const { requirePrivilege } = useJobPrivilegeRequirement()

  return {
    async run(vbds: FrontXoVbd[]) {
      const results = await Promise.allSettled(
        vbds.map(async vbd => {
          return await fetchDelete(`vbds/${vbd.id}`)
        })
      )

      results.forEach((result, index) => {
        if (result.status === 'rejected') {
          console.error(`Failed to delete VBD ${vbds[index].id}:`, result.reason)
        }
      })

      return results
    },

    validate: (isRunning, vbds: FrontXoVbd[], vm: FrontXoVm | undefined) => {
      if (!vbds || vbds.length === 0) {
        throw new JobError(t('job:vbd-delete:missing-vbd'))
      }

      if (isRunning) {
        throw new JobRunningError(t('job:delete:in-progress'))
      }

      if (vbds.some(vbd => vbd.attached && vbd.VM === vm?.id)) {
        throw new JobError(t('vm-running'))
      }

      if (vbds.some(vbd => vbd.attached)) {
        throw new JobError(t('vdi-in-use'))
      }

      requirePrivilege({ resource: 'vbd', action: 'delete', objects: vbds, knownFields: vbdFields })
    },
  }
})
