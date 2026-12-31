import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { getVmsPendingOperation } from '@/modules/vm/utils/xo-vm.util.ts'
import { objectIcon } from '@core/icons'
import { formatSizeRaw, type SizeInfo } from '@core/utils/size.util.ts'
import { HOST_ALLOWED_OPERATIONS, HOST_POWER_STATE, VM_OPERATIONS } from '@vates/types'
import { castArray } from 'lodash-es'

export type XoHostState = Lowercase<HOST_POWER_STATE> | 'disabled'

const RUNNING_CHANGING_STATE_OPERATIONS: Partial<HOST_ALLOWED_OPERATIONS>[] = [
  HOST_ALLOWED_OPERATIONS.SHUTDOWN,
  HOST_ALLOWED_OPERATIONS.REBOOT,
  HOST_ALLOWED_OPERATIONS.EVACUATE,
  HOST_ALLOWED_OPERATIONS.ENABLE,
]

const NOT_RUNNING_CHANGING_STATE_OPERATIONS: Partial<HOST_ALLOWED_OPERATIONS>[] = [HOST_ALLOWED_OPERATIONS.POWER_ON]

const SMART_REBOOT_SUSPENDING_VM_OPERATIONS: Partial<VM_OPERATIONS>[] = [
  VM_OPERATIONS.SUSPEND,
  VM_OPERATIONS.CLEAN_SHUTDOWN,
  VM_OPERATIONS.HARD_SHUTDOWN,
]

export function isHostRunning(host: FrontXoHost) {
  return host.power_state === HOST_POWER_STATE.RUNNING
}

export function isHostOperationPending(
  host: FrontXoHost,
  operations: HOST_ALLOWED_OPERATIONS[] | HOST_ALLOWED_OPERATIONS
) {
  const currentOperations = Object.values(host.current_operations)

  return castArray(operations).some(operation => currentOperations.includes(operation))
}

export function getHostPendingOperation(
  host: FrontXoHost,
  operations: HOST_ALLOWED_OPERATIONS[] | HOST_ALLOWED_OPERATIONS
) {
  const currentOperations = Object.values(host.current_operations)

  return castArray(operations).find(operation => currentOperations.includes(operation))
}

export function getHostPendingStateOperation(host: FrontXoHost) {
  return getHostPendingOperation(
    host,
    host.power_state === HOST_POWER_STATE.RUNNING
      ? RUNNING_CHANGING_STATE_OPERATIONS
      : NOT_RUNNING_CHANGING_STATE_OPERATIONS
  )
}

export function getHostSmartRebootVmOperation(host: FrontXoHost, residentVms: FrontXoVm[]) {
  if (host.enabled) {
    return undefined
  }
  return getVmsPendingOperation(residentVms, SMART_REBOOT_SUSPENDING_VM_OPERATIONS)
}

export function getHostState(host: FrontXoHost | undefined): XoHostState {
  if (!host || host.power_state === HOST_POWER_STATE.UNKNOWN) {
    return 'unknown'
  }

  if (host.power_state === HOST_POWER_STATE.HALTED) {
    return 'halted'
  }

  return host.enabled ? 'running' : 'disabled'
}

export function getHostCoreSocketInfo(host: FrontXoHost): string {
  return `${host.cpus.cores ?? 0} (${host.cpus.sockets ?? 0})`
}

export function getHostManufacturerInfo(host: FrontXoHost): string {
  const manufacturer = host.bios_strings['system-manufacturer'] ?? ''
  const productName = host.bios_strings['system-product-name']

  return manufacturer + (productName ? ` (${productName})` : '')
}

export function getHostRamProvisioning(host: FrontXoHost): { total: SizeInfo; used: SizeInfo; free: SizeInfo } {
  const size = host.memory.size
  const usage = host.memory.usage

  return {
    total: formatSizeRaw(size, 0),
    used: formatSizeRaw(usage, 0),
    free: formatSizeRaw(size - usage, 0),
  }
}

export function getHostIcon(host: FrontXoHost | undefined) {
  if (host === undefined) {
    return objectIcon('host', 'unknown')
  }

  if (getHostPendingStateOperation(host) !== undefined) {
    return objectIcon('host', 'busy')
  }

  return objectIcon('host', getHostState(host))
}

export type HostQuickAction = 'new-vm' | 'start' | 'shutdown' | 'reboot'

export function getHostQuickActions(host: FrontXoHost): HostQuickAction[] {
  return host.power_state === HOST_POWER_STATE.RUNNING ? ['new-vm', 'shutdown', 'reboot'] : ['new-vm', 'start']
}
