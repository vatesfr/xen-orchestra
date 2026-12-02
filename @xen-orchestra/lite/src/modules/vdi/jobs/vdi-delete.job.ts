import { vdisArg } from '@/modules/vdi/jobs/vdi-args.ts'
import { useVbdStore } from '@/stores/xen-api/vbd.store.ts'
import { useXenApiStore } from '@/stores/xen-api.store.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useVdiDeleteJob = defineJob('vdi.delete', [vdisArg], () => {
  const { t } = useI18n()
  const xapi = useXenApiStore().getXapi()
  const { getByOpaqueRefs: getVbds } = useVbdStore().subscribe()

  return {
    run: vdis => xapi.vdi.delete(vdis.map(vdi => vdi.$ref)),

    validate: (isRunning, vdis) => {
      if (vdis.length === 0) {
        throw new JobError(t('job:vdi-delete:missing-vdi'))
      }

      if (isRunning) {
        throw new JobRunningError(t('job:delete:in-progress'))
      }

      if (vdis.some(vdi => getVbds(vdi.VBDs).some(vbd => vbd.currently_attached))) {
        throw new JobError(t('vdi-in-use'))
      }
    },
  }
})
