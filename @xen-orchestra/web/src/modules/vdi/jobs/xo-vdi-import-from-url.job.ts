import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { useVdiSourcePrivilegeRequirement } from '@/modules/vdi/composables/use-vdi-source-privilege-requirement.composable.ts'
import type { VdiBasePayload } from '@/modules/vdi/jobs/xo-vdi-create.job.ts'
import { payloadArg } from '@/modules/vdi/jobs/xo-vdi-import-from-url-args.ts'
import type { FrontXoVdi } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { VDI_SOURCE } from '@/shared/constants.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

// No VM: the server only imports from a URL into an ISO SR, whose VDIs are not attached as disks
export type ImportVdiFromUrlPayload = Omit<VdiBasePayload, 'vm'> & { url: string }

export const useXoVdiImportFromUrlJob = defineJob('vdi.import-from-url', [payloadArg], () => {
  const { t } = useI18n()
  const { monitorTask } = useXoTaskUtils()

  const { requireSourcePrivilege } = useVdiSourcePrivilegeRequirement()

  return {
    async run(payload): Promise<FrontXoVdi['id']> {
      const { taskId } = await fetchPost<{ taskId: FrontXoTask['id'] }>(
        `srs/${payload.srId}/actions/import_vdi_from_url`,
        {
          url: payload.url,
          name_label: payload.name_label,
          ...(payload.name_description && { name_description: payload.name_description }),
        }
      )

      const { id } = await monitorTask<{ id: FrontXoVdi['id'] }>(taskId)

      return id
    },

    validate(_isRunning, payload) {
      if (payload === undefined) {
        throw new JobError(t('job:arg:missing-payload'))
      }

      if (!payload.srId) {
        throw new JobError(t('job:arg:sr-id-required'))
      }

      if (!payload.name_label) {
        throw new JobError(t('job:arg:name-required'))
      }

      if (!payload.url) {
        throw new JobError(t('job:arg:url-required'))
      }

      requireSourcePrivilege(VDI_SOURCE.URL, payload)
    },
  }
})
