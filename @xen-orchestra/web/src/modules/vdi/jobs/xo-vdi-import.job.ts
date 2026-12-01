import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { payloadArg } from '@/modules/vdi/jobs/xo-vdi-import-args.ts'
import type { FrontXoVdi } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { fetchPost, fetchUpload } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { VBD_MODE } from '@vates/types'
import { useI18n } from 'vue-i18n'

export type ImportVdiPayload = {
  srId: FrontXoSr['id']
  file: File
  name_label: string
  name_description?: string
  vm?: FrontXoVm['id']
}

export const useXoVdiImportJob = defineJob(
  'vdi.import',
  [payloadArg],
  () => {
    const { t } = useI18n()

    return {
      async run(payload): Promise<FrontXoVdi['id']> {
        const { id } = await fetchUpload<{ id: FrontXoVdi['id'] }>(`srs/${payload.srId}/vdis`, payload.file, {
          query: {
            raw: 'true',
            name_label: payload.name_label,
            ...(payload.name_description !== undefined &&
              payload.name_description !== '' && { name_description: payload.name_description }),
          },
        })

        if (payload.vm !== undefined) {
          await fetchPost('vbds', { VM: payload.vm, VDI: id, mode: VBD_MODE.RW })
        }

        return id
      },

      validate(isRunning, payload) {
        if (isRunning) {
          throw new JobRunningError(t('job:import:in-progress'))
        }

        if (payload === undefined) {
          throw new JobError(t('job:arg:missing-payload'))
        }

        if (!payload.srId) {
          throw new JobError(t('job:arg:sr-id-required'))
        }

        if (!payload.name_label) {
          throw new JobError(t('job:arg:name-required'))
        }

        if (payload.file === undefined) {
          throw new JobError(t('job:arg:file-required'))
        }
      },
    }
  },
  { warnBeforeUnload: true }
)
