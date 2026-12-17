import type { NewVbdPayload } from '@/modules/vbd/jobs/xo-vbd-create.job.ts'
import { useVdiSourcePrivilegeRequirement } from '@/modules/vdi/composables/use-vdi-source-privilege-requirement.composable.ts'
import type { VdiBasePayload } from '@/modules/vdi/jobs/xo-vdi-create.job.ts'
import { payloadArg } from '@/modules/vdi/jobs/xo-vdi-import-args.ts'
import type { FrontXoVdi } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import type { ImportVdiFormat } from '@/modules/vdi/utils/import-vdi-file.util.ts'
import { VDI_SOURCE } from '@/shared/constants.ts'
import { fetchPost, fetchUpload } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { VBD_MODE } from '@vates/types'
import { useI18n } from 'vue-i18n'

export type ImportVdiPayload = VdiBasePayload & { file: File; format: ImportVdiFormat }

export const useXoVdiImportJob = defineJob(
  'vdi.import',
  [payloadArg],
  () => {
    const { t } = useI18n()

    const { requireSourcePrivilege } = useVdiSourcePrivilegeRequirement()

    return {
      async run(payload): Promise<FrontXoVdi['id']> {
        const { id } = await fetchUpload<{ id: FrontXoVdi['id'] }>(`srs/${payload.srId}/vdis`, payload.file, {
          format: payload.format,
          name_label: payload.name_label,
          name_description: payload.name_description,
        })

        if (payload.vm !== undefined) {
          await fetchPost('vbds', { VM: payload.vm, VDI: id, mode: VBD_MODE.RW } satisfies NewVbdPayload)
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

        requireSourcePrivilege(VDI_SOURCE.FILE, payload)
      },
    }
  },
  { warnBeforeUnload: true }
)
