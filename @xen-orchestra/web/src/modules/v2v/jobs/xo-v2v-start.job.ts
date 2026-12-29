import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, defineJobArg, JobError, JobRunningError } from '@core/packages/job'
import { V2V_PLATFORM, type XoTask, type XoV2vStartPayload } from '@vates/types'
import { useI18n } from 'vue-i18n'

// The job identifies its arguments before validating them: a missing pool must not throw here
const poolArg = defineJobArg<FrontXoPool>({
  identify: (pool: FrontXoPool | undefined) => pool?.id,
  toArray: false,
})

const payloadArg = defineJobArg<XoV2vStartPayload>({
  identify: false,
  toArray: false,
})

const platformArg = defineJobArg<V2V_PLATFORM>({
  identify: false,
  toArray: false,
})

// Each platform has its own route, taking the same payload
const START_ACTIONS: Record<V2V_PLATFORM, string> = {
  [V2V_PLATFORM.VMWARE]: 'import_vms_from_vmware',
  [V2V_PLATFORM.HYPERV]: 'import_vms_from_hyperv',
}

export const useXoV2vStartJob = defineJob('v2v.start', [poolArg, payloadArg, platformArg], () => {
  const { t } = useI18n()

  return {
    // An import lasts hours: the task is not monitored, the caller links to it
    async run(pool: FrontXoPool, payload: XoV2vStartPayload, platform: V2V_PLATFORM): Promise<XoTask['id']> {
      const { taskId } = await fetchPost<{ taskId: XoTask['id'] }>(
        `pools/${pool.id}/actions/${START_ACTIONS[platform]}`,
        payload
      )

      return taskId
    },

    validate(
      isRunning,
      pool: FrontXoPool | undefined,
      payload: XoV2vStartPayload | undefined,
      platform: V2V_PLATFORM | undefined
    ) {
      if (isRunning) {
        throw new JobRunningError(t('job:v2v-start:in-progress'))
      }

      if (pool === undefined) {
        throw new JobError(t('job:arg:pool-id-required'))
      }

      // The platform comes with the connection of the payload
      if (payload === undefined || platform === undefined) {
        throw new JobError(t('job:arg:missing-payload'))
      }

      if (payload.vms.length === 0) {
        throw new JobError(t('job:v2v-start:missing-vm'))
      }
    },
  }
})
