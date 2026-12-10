import {
  type FrontXoHost,
  hostFields,
  useXoHostCollection,
} from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { addHostPayloadArg } from '@/modules/pool/jobs/xo-pool-add-host-args.ts'
import { xoPoolArg } from '@/modules/pool/jobs/xo-pool-args.ts'
import { type FrontXoPool, poolFields } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import type { XoTask } from '@vates/types'
import { useI18n } from 'vue-i18n'

export type PoolAddHostPayload = {
  hostId: FrontXoHost['id']
}

export const useXoPoolAddHostJob = defineJob('pool.add-host', [xoPoolArg, addHostPayloadArg], () => {
  const { t } = useI18n()
  const { monitorTask } = useXoTaskUtils()
  const { getHostById } = useXoHostCollection()
  const { requirePrivilege } = useJobPrivilegeRequirement()

  return {
    async run(pool: FrontXoPool, { hostId }: PoolAddHostPayload) {
      const { taskId } = await fetchPost<{ taskId: XoTask['id'] }>(`pools/${pool.id}/actions/add_host`, {
        host: hostId,
        force: true,
      })

      await monitorTask(taskId)
    },
    validate(isRunning, pool: FrontXoPool | undefined, payload: PoolAddHostPayload | undefined) {
      if (pool === undefined) {
        throw new JobError(t('job:arg:pool-id-required'))
      }

      if (isRunning) {
        throw new JobRunningError(t('job:pool-add-host:in-progress'))
      }

      if (payload !== undefined && payload.hostId === undefined) {
        throw new JobError(t('job:arg:host-required'))
      }

      requirePrivilege({ resource: 'pool', action: 'add-host', objects: pool, knownFields: poolFields })

      const host = payload === undefined ? undefined : getHostById(payload.hostId)

      if (host === undefined) {
        requirePrivilege({ resource: 'host', action: 'join-pool', objects: {}, knownFields: [] })

        return
      }

      requirePrivilege({ resource: 'host', action: 'join-pool', objects: host, knownFields: hostFields })
    },
  }
})
