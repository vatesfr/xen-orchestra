import { VM_POWER_STATE } from '@/libs/xen-api/xen-api.enums.ts'
import { vbdsArg } from '@/modules/vbd/jobs/vbd-args.ts'
import { vmArg } from '@/modules/vm/jobs/vm-args.ts'
import { areVmToolsDetected } from '@/modules/vm/utils/vm.util.ts'
import { useVmGuestMetricsStore } from '@/stores/xen-api/vm-guest-metrics.store.ts'
import { useXenApiStore } from '@/stores/xen-api.store.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useVbdDisconnectJob = defineJob('vbd.disconnect', [vbdsArg, vmArg], () => {
  const { t } = useI18n()
  const { getByOpaqueRef: getGuestMetrics } = useVmGuestMetricsStore().subscribe()
  const xapi = useXenApiStore().getXapi()

  return {
    run: vbds => xapi.vbd.unplug(vbds.map(vbd => vbd.$ref)),

    validate: (isRunning, vbds, vm) => {
      if (vbds.length === 0) {
        throw new JobError(t('job:vbd-disconnect:missing-vbd'))
      }

      if (isRunning) {
        throw new JobRunningError(t('job:disconnect:in-progress'))
      }

      if (vbds.some(vbd => !vbd.currently_attached)) {
        throw new JobError(t('job:vbd-disconnect:vbd-disconnected'))
      }

      if (!vm || vm.power_state !== VM_POWER_STATE.RUNNING) {
        throw new JobError(t('job:vm-not-running'))
      }

      if (!areVmToolsDetected(getGuestMetrics(vm.guest_metrics))) {
        throw new JobError(t('vm-tools-missing'))
      }
    },
  }
})
