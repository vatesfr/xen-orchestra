import { useXoHostCollection } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { useXoNetworkCollection } from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import { xoPifArg } from '@/modules/pif/jobs/xo-pif-args.ts'
import { type FrontXoPif, pifFields } from '@/modules/pif/remote-resources/use-xo-pif-collection.ts'
import { MANAGEMENT_MTU } from '@/modules/pif/utils/xo-pif.util.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import {
  HOST_POWER_STATE,
  IP_CONFIGURATION_MODE,
  IPV6_CONFIGURATION_MODE,
  PRIMARY_ADDRESS_TYPE,
  type XoTask,
} from '@vates/types'
import { useI18n } from 'vue-i18n'

function hasIpConfiguration(pif: FrontXoPif) {
  return pif.primaryAddressType === PRIMARY_ADDRESS_TYPE.IPV6
    ? pif.ipv6Mode !== IPV6_CONFIGURATION_MODE.NONE
    : pif.mode !== IP_CONFIGURATION_MODE.NONE
}

export const useXoPifManagementReconfigureJob = defineJob('pif.management-reconfigure', [xoPifArg], () => {
  const { t } = useI18n()
  const { monitorTask } = useXoTaskUtils()
  const { getHostById } = useXoHostCollection()
  const { getNetworkById } = useXoNetworkCollection()
  const { requirePrivilege } = useJobPrivilegeRequirement()

  return {
    async run(pif: FrontXoPif) {
      const { taskId } = await fetchPost<{ taskId: XoTask['id'] }>(
        `hosts/${pif.$host}/actions/management_reconfigure`,
        { pif: pif.id }
      )

      return monitorTask(taskId)
    },

    validate: (isRunning, pif: FrontXoPif | undefined) => {
      if (isRunning) {
        throw new JobRunningError(t('job:pif-management-reconfigure:in-progress'))
      }

      if (!pif) {
        throw new JobError(t('job:arg:missing-payload'))
      }

      requirePrivilege({ resource: 'pif', action: 'update:management', objects: pif, knownFields: pifFields })

      const host = getHostById(pif.$host)

      if (host?.power_state !== HOST_POWER_STATE.RUNNING) {
        throw new JobError(t('job:pif-management-reconfigure:bad-power-state'))
      }

      if (pif.management) {
        throw new JobError(t('job:pif-management-reconfigure:current-pif'))
      }

      const network = getNetworkById(pif.$network)

      if (network?.MTU !== MANAGEMENT_MTU) {
        throw new JobError(t('job:pif-management-reconfigure:invalid-mtu', { mtu: MANAGEMENT_MTU }))
      }

      if (!hasIpConfiguration(pif)) {
        throw new JobError(t('job:pif-management-reconfigure:missing-ip'))
      }
    },
  }
})
