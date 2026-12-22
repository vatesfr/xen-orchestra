import { useXoHostCollection } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { useXoNetworkCollection } from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import { xoPifArg } from '@/modules/pif/jobs/xo-pif-args.ts'
import { useXoPifCollection, type FrontXoPif } from '@/modules/pif/remote-resources/use-xo-pif-collection.ts'
import { MANAGEMENT_MTU } from '@/modules/pif/utils/xo-pif.util.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { HOST_POWER_STATE, IP_CONFIGURATION_MODE, type XoTask } from '@vates/types'
import { useI18n } from 'vue-i18n'

export const useXoPifMoveManagementJob = defineJob('pif.move-management', [xoPifArg], () => {
  const { t } = useI18n()
  const { monitorTask } = useXoTaskUtils()
  const { getHostById } = useXoHostCollection()
  const { getNetworkById } = useXoNetworkCollection()
  const { pifsByHost } = useXoPifCollection()

  return {
    async run(pif: FrontXoPif) {
      const { taskId } = await fetchPost<{ taskId: XoTask['id'] }>(`hosts/${pif.$host}/actions/move_management_ip`, {
        pifId: pif.id,
      })

      return monitorTask(taskId)
    },

    validate: (isRunning, pif: FrontXoPif | undefined) => {
      if (!pif) {
        throw new JobError(t('job:arg:missing-payload'))
      }

      if (isRunning) {
        throw new JobRunningError(t('job:pif-move-management:in-progress'))
      }

      const host = getHostById(pif.$host)

      if (host?.power_state !== HOST_POWER_STATE.RUNNING) {
        throw new JobError(t('job:pif-move-management:bad-power-state'))
      }

      if (pif.management) {
        throw new JobError(t('job:pif-move-management:current-pif'))
      }

      if (!pif.attached) {
        throw new JobError(t('job:pif-move-management:pif-disconnected'))
      }

      const network = getNetworkById(pif.$network)

      if (network?.MTU !== MANAGEMENT_MTU) {
        throw new JobError(t('job:pif-move-management:invalid-mtu', { mtu: MANAGEMENT_MTU }))
      }

      if (pif.mode !== IP_CONFIGURATION_MODE.NONE) {
        throw new JobError(t('job:pif-move-management:already-has-an-ip'))
      }

      const hostPifs = pifsByHost.value.get(pif.$host)

      const currentManagementPif = hostPifs?.find(p => p.management)

      if (!currentManagementPif) {
        throw new JobError(t('job:pif-move-management:missing-management-pif'))
      }

      if (currentManagementPif.mode !== IP_CONFIGURATION_MODE.STATIC) {
        throw new JobError(t('job:pif-move-management:management-pif-not-static'))
      }
    },
  }
})
