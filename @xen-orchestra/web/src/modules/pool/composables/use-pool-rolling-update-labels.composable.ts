import { useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createMapper } from '@core/packages/mapper'
import type {
  PoolRollingUpdatePrecheck,
  PoolRollingUpdateRecoveryError,
  PoolRollingUpdateRecoveryOperatorChange,
  PoolRollingUpdateRecoveryUnrestoredItem,
  PoolRollingUpdateRecoveryVmConflict,
  XoVm,
} from '@vates/types'
import { useI18n } from 'vue-i18n'

type RollingUpdateItemType =
  | PoolRollingUpdateRecoveryUnrestoredItem['type']
  | PoolRollingUpdateRecoveryOperatorChange['type']

export function usePoolRollingUpdateLabels() {
  const { t } = useI18n()

  const { getVmById } = useXoVmCollection()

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
      vmsInvalidHvmSerial: t('rolling-update:check:vms-invalid-hvm-serial'),
      vmsNotMigratable: t('rolling-update:check:vms-not-migratable'),
      unknown: '',
    }),
    'unknown'
  )

  function getCheckLabel(checkId: PoolRollingUpdatePrecheck['id']) {
    return getKnownCheckLabel(checkId) || checkId
  }

  function getItemTypeLabel(type: RollingUpdateItemType) {
    switch (type) {
      case 'autoPowerOn':
        return t('rolling-update:item-type:auto-power-on')
      case 'ha':
        return t('rolling-update:item-type:ha')
      case 'haHeartbeatSr':
        return t('rolling-update:item-type:ha-heartbeat-sr')
      case 'haltedPinnedVm':
        return t('rolling-update:item-type:halted-pinned-vm')
      case 'host':
        return t('rolling-update:item-type:host')
      case 'loadBalancer':
        return t('rolling-update:item-type:load-balancer')
      case 'schedule':
        return t('rolling-update:item-type:schedule')
      case 'vm':
        return t('rolling-update:item-type:vm')
      case 'wlb':
        return t('rolling-update:item-type:wlb')
    }
  }

  /** The kind and the name of an item of a run, e.g. "Schedule nightly" */
  function getItemLabel(item: { type: RollingUpdateItemType; id: string; name?: string }) {
    return `${getItemTypeLabel(item.type)} ${item.name ?? item.id}`
  }

  function getOperatorChangeLabel(change: PoolRollingUpdateRecoveryOperatorChange) {
    const item = getItemLabel(change)

    return change.observed === 'enabled'
      ? t('rolling-update:operator-change:enabled', { item })
      : t('rolling-update:operator-change:missing', { item })
  }

  function getVmConflictLabel(conflict: PoolRollingUpdateRecoveryVmConflict, host: string) {
    const vm = conflict.vmName ?? conflict.vmId

    switch (conflict.reason) {
      case 'stopped':
        return t('rolling-update:vm-conflict:stopped', { vm, host })
      case 'deleted':
        return t('rolling-update:vm-conflict:deleted', { vm, host })
      case 'migration-failed':
        return t('rolling-update:vm-conflict:migration-failed', { vm, host })
    }
  }

  function getKnownReasonLabel(code: string) {
    switch (code) {
      case 'HOST_NOT_ENOUGH_FREE_MEMORY':
        return t('rolling-update:reason:host-not-enough-free-memory')
      case 'VM_LACKS_FEATURE':
        return t('rolling-update:reason:vm-lacks-feature')
      case 'VM_REQUIRES_NETWORK':
        return t('rolling-update:reason:vm-requires-network')
      case 'VM_REQUIRES_SR':
        return t('rolling-update:reason:vm-requires-sr')
      default:
        return undefined
    }
  }

  /** Why a VM cannot be migrated, in words when the XAPI code is known, e.g. "… (VM_REQUIRES_SR)" */
  function getReasonLabel(code: string) {
    const label = getKnownReasonLabel(code)

    return label === undefined ? code : `${label} (${code})`
  }

  /**
   * One line for an error of a run: its details are shown apart. The message of a command which fails on a host holds
   * its whole output, e.g. the one of `yum update`
   */
  function getErrorSummary(error: PoolRollingUpdateRecoveryError) {
    const { code, message, params } = error

    if (code === 'CANNOT_EVACUATE_HOST' && Array.isArray(params) && typeof params[0] === 'string') {
      return t('rolling-update:error:cannot-evacuate-host', { reason: getReasonLabel(params[0]) })
    }

    // the same check as before the run, done again before each evacuation: its own message is only "incorrect state"
    const data = error.data as { property?: string; actual?: { id: XoVm['id'] }[] } | undefined
    if (data?.property === 'vmsInvalidHvmSerial' && Array.isArray(data.actual)) {
      const vms = data.actual.map(({ id }) => getVmById(id)?.name_label ?? id).join(', ')

      return `${getCheckLabel('vmsInvalidHvmSerial')} (${vms})`
    }

    return message?.split('\n')[0] ?? (code !== undefined ? String(code) : t('error'))
  }

  return { getCheckLabel, getItemLabel, getOperatorChangeLabel, getVmConflictLabel, getReasonLabel, getErrorSummary }
}
