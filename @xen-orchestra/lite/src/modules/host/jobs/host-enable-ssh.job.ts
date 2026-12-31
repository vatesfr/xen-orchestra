import { hostArg } from '@/modules/host/jobs/host-args.ts'
import { isHostSshManageable } from '@/modules/host/utils/host.util.ts'
import { useHostMetricsStore } from '@/stores/xen-api/host-metrics.store.ts'
import { useXenApiStore } from '@/stores/xen-api.store.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useHostEnableSshJob = defineJob('host.enable-ssh', [hostArg], () => {
  const xapi = useXenApiStore().getXapi()
  const { t } = useI18n()
  const { isHostRunning } = useHostMetricsStore().subscribe()

  return {
    run: host => xapi.host.enableSsh(host.$ref),

    validate: (isRunning, host) => {
      if (host === undefined) {
        throw new JobError(t('job:host-enable-ssh:missing-host'))
      }

      if (isRunning) {
        throw new JobRunningError(t('job:host-enable-ssh:in-progress'))
      }

      if (!isHostSshManageable(host)) {
        throw new JobError(t('job:host-enable-ssh:unsupported-version'))
      }

      if (!isHostRunning(host)) {
        throw new JobError(t('job:host-enable-ssh:bad-power-state'))
      }
    },
  }
})
