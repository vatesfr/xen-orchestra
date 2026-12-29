import { getV2vAddress } from '@/modules/v2v/utils/v2v-source.util.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, defineJobArg, JobError, JobRunningError } from '@core/packages/job'
import type { XoV2vInventory, XoV2vInventoryPayload } from '@vates/types'
import { useI18n } from 'vue-i18n'

// The job identifies its arguments before validating them: a missing source must not throw here
const sourceArg = defineJobArg<XoV2vInventoryPayload>({
  identify: (source: XoV2vInventoryPayload | undefined) =>
    source === undefined ? undefined : getV2vAddress(source.connection),
  toArray: false,
})

export const useXoV2vInventoryJob = defineJob('v2v.inventory', [sourceArg], () => {
  const { t } = useI18n()

  return {
    run(source: XoV2vInventoryPayload) {
      return fetchPost<XoV2vInventory>('v2v/inventory', source)
    },

    validate(isRunning, source: XoV2vInventoryPayload | undefined) {
      if (isRunning) {
        throw new JobRunningError(t('job:connect:in-progress'))
      }

      if (source === undefined) {
        throw new JobError(t('job:arg:missing-payload'))
      }
    },
  }
})
