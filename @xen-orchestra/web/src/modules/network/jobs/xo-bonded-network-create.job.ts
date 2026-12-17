import type { BaseNetworkPayload } from '@/modules/network/form/use-network-form-base.ts'
import { poolFields, useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, defineJobArg, JobError, JobRunningError } from '@core/packages/job'
import type { BOND_MODE, XoNetwork, XoPif, XoTask } from '@vates/types'
import { useI18n } from 'vue-i18n'

// Payload that the REST API expects
export type NewBondedNetworkPayload = BaseNetworkPayload & {
  pifIds: XoPif['id'][]
  bondMode: BOND_MODE
}

const payloadsArg = defineJobArg<NewBondedNetworkPayload>({
  identify: payload => payload.poolId,
  toArray: true,
})

export const useXoBondedNetworkCreateJob = defineJob('bonded-network.create', [payloadsArg], () => {
  const { monitorTask } = useXoTaskUtils()
  const { t } = useI18n()
  const { getPoolsByIds } = useXoPoolCollection()
  const { requirePrivilege } = useJobPrivilegeRequirement()

  return {
    run(payloads): Promise<PromiseSettledResult<XoNetwork['id']>[]> {
      return Promise.allSettled(
        payloads.map(async payload => {
          const { poolId, ...rest } = payload
          const { taskId } = await fetchPost<{ taskId: XoTask['id'] }>(
            `pools/${poolId}/actions/create_bonded_network`,
            rest
          )
          const { id } = await monitorTask<{ id: XoNetwork['id'] }>(taskId)

          return id
        })
      )
    },

    validate(isRunning, payloads) {
      if (isRunning) {
        throw new JobRunningError(t('job:create:in-progress'))
      }

      if (payloads.length === 0) {
        throw new JobError(t('job:arg:missing-payload'))
      }

      payloads.forEach(payload => {
        if (payload.poolId === undefined) {
          throw new JobError(t('job:arg:pool-id-required'))
        }

        if (payload.name.length === 0) {
          throw new JobError(t('job:arg:name-required'))
        }

        if (payload.pifIds === undefined || payload.pifIds.length === 0) {
          throw new JobError(t('job:arg:pif-ids-required'))
        }

        if (payload.bondMode === undefined) {
          throw new JobError(t('job:arg:bond-mode-required'))
        }
      })

      const pools = getPoolsByIds(payloads.map(payload => payload.poolId))

      requirePrivilege({ resource: 'pool', action: 'create:network', objects: pools, knownFields: poolFields })

      requirePrivilege({ resource: 'network', action: 'create', objects: {}, knownFields: [] })
    },
  }
})
