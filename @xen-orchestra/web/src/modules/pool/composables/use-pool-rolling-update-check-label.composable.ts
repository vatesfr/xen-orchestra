import { createMapper } from '@core/packages/mapper'
import type { PoolRollingUpdatePrecheck } from '@vates/types'
import { useI18n } from 'vue-i18n'

export function usePoolRollingUpdateCheckLabel() {
  const { t } = useI18n()

  const getKnownCheckLabel = createMapper<string, string>(
    () => ({
      hostsEnabled: t('rolling-update:check:hosts-enabled'),
      hostsRunning: t('rolling-update:check:hosts-running'),
      license: t('rolling-update:check:license'),
      linstorHealth: t('rolling-update:check:linstor-health'),
      linstorPackages: t('rolling-update:check:linstor-packages'),
      missingPatchesListing: t('rolling-update:check:missing-patches-listing'),
      partiallyUpdatedPool: t('rolling-update:check:partially-updated-pool'),
      pausedHa: t('rolling-update:check:paused-ha'),
      pausedLoadBalancer: t('rolling-update:check:paused-load-balancer'),
      pausedSchedules: t('rolling-update:check:paused-schedules'),
      pendingGuidances: t('rolling-update:check:pending-guidances'),
      pinnedVms: t('rolling-update:check:pinned-vms'),
      rollingUpdateRecovery: t('rolling-update:check:rolling-update-recovery'),
      runningBackups: t('rolling-update:check:running-backups'),
      runningRollingOperation: t('rolling-update:check:running-rolling-operation'),
      vmRestartGuidances: t('rolling-update:check:vm-restart-guidances'),
      vmsNotMigratable: t('rolling-update:check:vms-not-migratable'),
      unknown: '',
    }),
    'unknown'
  )

  return (checkId: PoolRollingUpdatePrecheck['id']) => getKnownCheckLabel(checkId) || checkId
}
