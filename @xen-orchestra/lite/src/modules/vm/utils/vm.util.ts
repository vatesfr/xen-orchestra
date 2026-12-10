import { areSomeVmOperationAllowed, isVmOperationPending } from '@/libs/vm.ts'
import { DOMAIN_TYPE, VM_OPERATION, VM_POWER_STATE } from '@/libs/xen-api/xen-api.enums.ts'
import type {
  XenApiVbd,
  XenApiVdi,
  XenApiVm,
  XenApiVmGuestMetrics,
  XenApiVmMetrics,
} from '@/libs/xen-api/xen-api.types.ts'
import { objectIcon } from '@core/icons'
import { toLower } from 'lodash-es'

export const CHANGING_STATE_OPERATIONS: VM_OPERATION[] = [
  VM_OPERATION.START,
  VM_OPERATION.START_ON,
  VM_OPERATION.PAUSE,
  VM_OPERATION.UNPAUSE,
  VM_OPERATION.RESUME,
  VM_OPERATION.SUSPEND,
  VM_OPERATION.CLEAN_REBOOT,
  VM_OPERATION.HARD_REBOOT,
  VM_OPERATION.SHUTDOWN,
  VM_OPERATION.CLEAN_SHUTDOWN,
  VM_OPERATION.HARD_SHUTDOWN,
  VM_OPERATION.SNAPSHOT,
  VM_OPERATION.DESTROY,
  VM_OPERATION.CLONE,
  VM_OPERATION.COPY,
  VM_OPERATION.EXPORT,
  VM_OPERATION.IMPORT,
]

export const MIGRATION_OPERATIONS: VM_OPERATION[] = [VM_OPERATION.MIGRATE_SEND, VM_OPERATION.POOL_MIGRATE]

/**
 * Adapted from `getVmGuestToolsProps` in xo-server (`packages/xo-server/src/xapi-object-to-xo.mjs`),
 * which computes `managementAgentDetected` and `pvDriversDetected` on XO VM objects.
 *
 * The XS < 7 fallback (`PV_drivers_detected ?? hasPvVersion`) is intentionally not reproduced.
 *
 * @see https://github.com/vatesfr/xen-orchestra/blob/master/packages/xo-server/src/xapi-object-to-xo.mjs
 */
export function areVmToolsDetected(guestMetrics: XenApiVmGuestMetrics | undefined): boolean {
  if (guestMetrics === undefined) {
    return false
  }

  const { major, minor } = guestMetrics.PV_drivers_version
  const hasPvVersion = major !== undefined && minor !== undefined

  const pvDriversDetected = guestMetrics.PV_drivers_detected
  const managementAgentDetected = hasPvVersion || guestMetrics.other['feature-static-ip-setting'] === '1'

  return managementAgentDetected && pvDriversDetected
}

export function isVmOperationBlocked(vm: XenApiVm, operation: VM_OPERATION) {
  return vm.blocked_operations[operation] !== undefined
}

export function isVmMigrationBlocked(vm: XenApiVm) {
  return MIGRATION_OPERATIONS.some(operation => isVmOperationBlocked(vm, operation))
}

export type VmMigrationBlocker = 'in-progress' | 'blocked-operation' | 'bad-power-state' | 'not-allowed'

export function getVmMigrationBlocker(vm: XenApiVm): VmMigrationBlocker | undefined {
  if (isVmOperationPending(vm, MIGRATION_OPERATIONS)) {
    return 'in-progress'
  }

  if (isVmMigrationBlocked(vm)) {
    return 'blocked-operation'
  }

  if (vm.power_state !== VM_POWER_STATE.RUNNING) {
    return 'bad-power-state'
  }

  if (!areSomeVmOperationAllowed(vm, VM_OPERATION.POOL_MIGRATE)) {
    return 'not-allowed'
  }

  return undefined
}

export function isVmMigratable(vm: XenApiVm) {
  return getVmMigrationBlocker(vm) === undefined
}

export function isVmDeletionBlocked(vm: XenApiVm) {
  return isVmOperationBlocked(vm, VM_OPERATION.DESTROY)
}

export function getVmIcon(vm: XenApiVm) {
  return objectIcon('vm', toLower(vm.power_state))
}

export function getVmVcpus(
  vm: XenApiVm,
  metrics: XenApiVmMetrics | undefined,
  guestMetrics: XenApiVmGuestMetrics | undefined
): number {
  if (vm.power_state === VM_POWER_STATE.RUNNING && metrics !== undefined && areVmToolsDetected(guestMetrics)) {
    return metrics.VCPUs_number
  }

  return vm.VCPUs_at_startup
}

export function getDiskVdiRefs(vbds: XenApiVbd[]) {
  return vbds.filter(vbd => vbd.type === 'Disk').map(vbd => vbd.VDI)
}

export function getVdisTotalSize(vdis: XenApiVdi[]) {
  return vdis.reduce((total, vdi) => total + (vdi.virtual_size ?? 0), 0)
}

export function getVmIpAddresses(guestMetrics: XenApiVmGuestMetrics | undefined): string[] {
  return [...new Set(Object.values(guestMetrics?.networks ?? {}).sort())]
}

/**
 * @see `packages/xo-server/src/xapi/utils.mjs`:57
 **/
export function getVmDomainType(vm: XenApiVm) {
  if (
    vm.domain_type !== undefined && // XS < 7.5
    vm.domain_type !== 'unspecified' // detection failed
  ) {
    return vm.domain_type
  }

  return vm.HVM_boot_policy === '' ? 'pv' : 'hvm'
}

export function isPvVm(vm: XenApiVm) {
  return getVmDomainType(vm) === DOMAIN_TYPE.PV
}

export type VmPowerStateAction =
  | 'start'
  | 'pause'
  | 'suspend'
  | 'resume'
  | 'reboot'
  | 'force-reboot'
  | 'shutdown'
  | 'force-shutdown'

const POWER_STATES_BY_VM_POWER_STATE_ACTION: Record<VmPowerStateAction, VM_POWER_STATE[]> = {
  start: [VM_POWER_STATE.HALTED],
  pause: [VM_POWER_STATE.RUNNING],
  suspend: [VM_POWER_STATE.RUNNING],
  resume: [VM_POWER_STATE.SUSPENDED, VM_POWER_STATE.PAUSED],
  reboot: [VM_POWER_STATE.RUNNING, VM_POWER_STATE.PAUSED],
  'force-reboot': [VM_POWER_STATE.RUNNING, VM_POWER_STATE.PAUSED],
  shutdown: [VM_POWER_STATE.RUNNING],
  'force-shutdown': [VM_POWER_STATE.RUNNING, VM_POWER_STATE.SUSPENDED, VM_POWER_STATE.PAUSED],
}

export function isVmAllowingPowerStateAction(vm: XenApiVm, action: VmPowerStateAction) {
  return POWER_STATES_BY_VM_POWER_STATE_ACTION[action].includes(vm.power_state)
}

export function areAllVmsAllowingPowerStateAction(vms: XenApiVm[], action: VmPowerStateAction) {
  return vms.every(vm => isVmAllowingPowerStateAction(vm, action))
}

export function getVmsAllowingPowerStateAction(vms: XenApiVm[], action: VmPowerStateAction) {
  return vms.filter(vm => isVmAllowingPowerStateAction(vm, action))
}

type VmPowerStateQuickAction = Exclude<VmPowerStateAction, 'pause' | 'suspend'>

export type VmQuickAction = VmPowerStateQuickAction | 'migrate' | 'snapshot'

function getVmPowerStateQuickActions(vm: XenApiVm, areToolsDetected: boolean): VmPowerStateQuickAction[] {
  switch (vm.power_state) {
    case VM_POWER_STATE.RUNNING:
      return areToolsDetected ? ['shutdown', 'reboot'] : ['force-shutdown', 'force-reboot']
    case VM_POWER_STATE.HALTED:
      return ['start']
    case VM_POWER_STATE.PAUSED:
    case VM_POWER_STATE.SUSPENDED:
      return ['resume']
  }
}

export function getVmQuickActions(vm: XenApiVm, areToolsDetected: boolean): VmQuickAction[] {
  return [...getVmPowerStateQuickActions(vm, areToolsDetected), 'migrate', 'snapshot']
}
