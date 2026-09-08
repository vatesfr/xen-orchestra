import { payloadsArg } from '@/modules/network/jobs/xo-network-create-args.ts'
import { poolFields, useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import type { XoNetwork, XoPif, XoPool, XoTask } from '@vates/types'
import { useI18n } from 'vue-i18n'

// Base payload common to all network types
export type BaseNewNetworkPayload = {
  poolId: XoPool['id']
  name: string
  description?: string
  mtu?: number
  nbd?: boolean
  insecureNbd?: boolean
}

// Payload that the REST API expects
export type NewNetworkPayload = BaseNewNetworkPayload & {
  pif: XoPif['id']
  vlan?: number
}

export const useXoNetworkCreateJob = defineJob('network.create', [payloadsArg], () => {
  const { monitorTask } = useXoTaskUtils()
  const { t } = useI18n()
  const { getPoolsByIds } = useXoPoolCollection()
  const { requirePrivilege } = useJobPrivilegeRequirement()

  return {
    run(payloads): Promise<PromiseSettledResult<XoNetwork['id']>[]> {
      return Promise.allSettled(
        payloads.map(async payload => {
          const { poolId, ...rest } = payload
          const { taskId } = await fetchPost<{ taskId: XoTask['id'] }>(`pools/${poolId}/actions/create_network`, rest)
          const { id } = await monitorTask<{ id: XoNetwork['id'] }>(taskId)

          return id
        })
      )
    },

    validate(isRunning, payloads) {
      if (isRunning) {
        throw new JobRunningError(t('job:create:in-progress'))
      }

      requirePrivilege({ resource: 'network', action: 'create', objects: {}, knownFields: [] })

      if (payloads.length === 0) {
        throw new JobError(t('job:arg:missing-payload'))
      }

      const pools = getPoolsByIds(payloads.map(payload => payload.poolId))

      requirePrivilege({ resource: 'pool', action: 'create:network', objects: pools, knownFields: poolFields })

      payloads.forEach(payload => {
        if (payload.poolId === undefined) {
          throw new JobError(t('job:arg:pool-id-required'))
        }

        if (payload.name.length === 0) {
          throw new JobError(t('job:arg:name-required'))
        }

        if (payload.pif === undefined) {
          throw new JobError(t('job:arg:pif-id-required'))
        }

        if (payload.vlan === undefined) {
          throw new JobError(t('job:arg:vlan-required'))
        }

        if (payload.nbd && payload.insecureNbd) {
          throw new JobError(t('job:arg:nbd-and-insecure-nbd-exclusive'))
        }
      })
    },
  }
})
