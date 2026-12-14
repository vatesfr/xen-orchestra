import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { isVmAllowingOperation, type VmPowerStateOperation } from '@/modules/vm/utils/xo-vm.util.ts'
import { VM_OPERATIONS } from '@vates/types'

type VmBulkPowerStateActionConfig = {
  getOperation?: (vm: FrontXoVm) => VmPowerStateOperation
  blockedReasonKey: string
  titleKey: string
  summaryKey: string
  confirmLabelKey: string
}

export type VmBulkPowerStateOperation =
  | typeof VM_OPERATIONS.START
  | typeof VM_OPERATIONS.PAUSE
  | typeof VM_OPERATIONS.RESUME
  | typeof VM_OPERATIONS.SUSPEND
  | typeof VM_OPERATIONS.CLEAN_REBOOT
  | typeof VM_OPERATIONS.HARD_REBOOT
  | typeof VM_OPERATIONS.CLEAN_SHUTDOWN
  | typeof VM_OPERATIONS.HARD_SHUTDOWN

export const VM_BULK_POWER_STATE_ACTIONS: Record<VmBulkPowerStateOperation, VmBulkPowerStateActionConfig> = {
  [VM_OPERATIONS.START]: {
    blockedReasonKey: 'job:vm-start:blocked-operation',
    titleKey: 'partial-start',
    summaryKey: 'only-n-of-total-vms-will-be-started',
    confirmLabelKey: 'action:start-n-vms',
  },
  [VM_OPERATIONS.PAUSE]: {
    blockedReasonKey: 'job:vm-pause:blocked-operation',
    titleKey: 'partial-pause',
    summaryKey: 'only-n-of-total-vms-will-be-paused',
    confirmLabelKey: 'action:pause-n-vms',
  },
  [VM_OPERATIONS.RESUME]: {
    getOperation: vm =>
      isVmAllowingOperation(vm, VM_OPERATIONS.UNPAUSE) ? VM_OPERATIONS.UNPAUSE : VM_OPERATIONS.RESUME,
    blockedReasonKey: 'job:vm-resume:blocked-operation',
    titleKey: 'partial-resume',
    summaryKey: 'only-n-of-total-vms-will-be-resumed',
    confirmLabelKey: 'action:resume-n-vms',
  },
  [VM_OPERATIONS.SUSPEND]: {
    blockedReasonKey: 'job:vm-suspend:blocked-operation',
    titleKey: 'partial-suspension',
    summaryKey: 'only-n-of-total-vms-will-be-suspended',
    confirmLabelKey: 'action:suspend-n-vms',
  },
  [VM_OPERATIONS.CLEAN_REBOOT]: {
    blockedReasonKey: 'job:vm-reboot:blocked-operation',
    titleKey: 'partial-reboot',
    summaryKey: 'only-n-of-total-vms-will-be-rebooted',
    confirmLabelKey: 'action:reboot-n-vms',
  },
  [VM_OPERATIONS.HARD_REBOOT]: {
    blockedReasonKey: 'job:vm-force-reboot:blocked-operation',
    titleKey: 'partial-force-reboot',
    summaryKey: 'only-n-of-total-vms-will-be-force-rebooted',
    confirmLabelKey: 'action:force-reboot-n-vms',
  },
  [VM_OPERATIONS.CLEAN_SHUTDOWN]: {
    blockedReasonKey: 'job:vm-shutdown:blocked-operation',
    titleKey: 'partial-shutdown',
    summaryKey: 'only-n-of-total-vms-will-be-shut-down',
    confirmLabelKey: 'action:shutdown-n-vms',
  },
  [VM_OPERATIONS.HARD_SHUTDOWN]: {
    blockedReasonKey: 'job:vm-force-shutdown:blocked-operation',
    titleKey: 'partial-force-shutdown',
    summaryKey: 'only-n-of-total-vms-will-be-force-shut-down',
    confirmLabelKey: 'action:force-shutdown-n-vms',
  },
}
