import type { SupportBundlePayload } from '@/modules/appliance/types/support-bundle.type.ts'
import { fetchPostDownload } from '@/shared/utils/fetch.util.ts'
import { defineJob, defineJobArg, JobError, JobRunningError } from '@core/packages/job'
import { downloadBlob } from '@core/utils/download-file.utils.ts'
import { useI18n } from 'vue-i18n'

const DEFAULT_FILE_NAME = 'xo-support-bundle.ndjson.gz.pgp'

const payloadArg = defineJobArg<SupportBundlePayload>({
  identify: false,
  toArray: false,
})

export const useSupportBundleExportJob = defineJob('support-bundle.export', [payloadArg], () => {
  const { t } = useI18n()

  return {
    async run(payload: SupportBundlePayload) {
      const { content, name = DEFAULT_FILE_NAME } = await fetchPostDownload('xoa/support-bundle', payload)

      downloadBlob(content, name)
    },

    validate(isRunning, payload: SupportBundlePayload | undefined) {
      if (isRunning) {
        throw new JobRunningError(t('job:support-bundle-export:in-progress'))
      }

      if (payload === undefined) {
        throw new JobError(t('job:arg:missing-payload'))
      }

      if (payload.passphrase === '') {
        throw new JobError(t('job:arg:passphrase-required'))
      }
    },
  }
})
