import type { XenApiVdi, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { newVbdPayloadArg } from '@/modules/vbd/jobs/vbd-create-args.ts'
import { useXenApiStore } from '@/stores/xen-api.store.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import type { VBD_MODE } from '@vates/types/common'
import { useI18n } from 'vue-i18n'

export type NewVbdPayload = {
  vmRef: XenApiVm['$ref']
  vdiRef: XenApiVdi['$ref']
  mode: VBD_MODE
  bootable: boolean
}

export const useVbdCreateJob = defineJob('vbd.create', [newVbdPayloadArg], () => {
  const { t } = useI18n()
  const xapi = useXenApiStore().getXapi()

  return {
    run: payloads => Promise.all(payloads.map(({ vmRef, ...params }) => xapi.vbd.create({ vmRefs: vmRef, ...params }))),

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
