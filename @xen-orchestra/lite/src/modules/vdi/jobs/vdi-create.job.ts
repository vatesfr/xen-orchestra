import type { XenApiSr, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { newVdiPayloadArg } from '@/modules/vdi/jobs/vdi-create-args.ts'
import { useXenApiStore } from '@/stores/xen-api.store.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { VBD_MODE } from '@vates/types/common'
import { useI18n } from 'vue-i18n'

export type NewVdiPayload = {
  vmRef: XenApiVm['$ref']
  SR: XenApiSr['$ref']
  name_label: string
  name_description: string
  virtual_size: number
  read_only: boolean
  bootable: boolean
}

export const useVdiCreateJob = defineJob('vdi.create', [newVdiPayloadArg], () => {
  const { t } = useI18n()
  const xapi = useXenApiStore().getXapi()

  return {
    run: payloads =>
      Promise.all(
        payloads.map(async ({ vmRef, bootable, ...vdiParams }) => {
          const vdiRef = await xapi.vdi.create(vdiParams)

          return xapi.vbd.create({
            vmRefs: vmRef,
            vdiRef,
            bootable,
            mode: vdiParams.read_only ? VBD_MODE.RO : VBD_MODE.RW,
          })
        })
      ),

    validate: (isRunning, payloads) => {
      if (payloads.length === 0) {
        throw new JobError(t('job:arg:missing-payload'))
      }

      if (isRunning) {
        throw new JobRunningError(t('job:create:in-progress'))
      }
    },
  }
})
