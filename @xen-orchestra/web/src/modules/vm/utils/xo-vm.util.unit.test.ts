import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import {
  areAllVmsAllowingOperation,
  areVmsOperationPending,
  extractVmHostId,
  getVmContainerVmsRoute,
  getVmIcon,
  getVmIpAddresses,
  getVmPendingPowerStateOperation,
  getVmQuickActions,
  getVmsAllowingOperation,
  getVmsPendingOperation,
  getVmSkipReason,
  hasVmGuestTools,
  isVmAllowingOperation,
  isVmInactive,
  isVmMissingGuestToolsFor,
  isVmOperationPending,
  isVmRunning,
  notAllVmsAllowingOperation,
} from '@/modules/vm/utils/xo-vm.util.ts'
import { createVm } from '@/test/create-vm.ts'
import { objectIcon } from '@core/icons'
import { VM_OPERATIONS, VM_POWER_STATE } from '@vates/types'

describe('isVmOperationPending', () => {
  it('matches a single operation', () => {
    const vm = createVm({ current_operations: { 'task-1': VM_OPERATIONS.START } })

    expect(isVmOperationPending(vm, VM_OPERATIONS.START)).toBe(true)
  })

  it('matches when given an array of operations', () => {
    const vm = createVm({ current_operations: { 'task-1': VM_OPERATIONS.SNAPSHOT } })

    expect(isVmOperationPending(vm, [VM_OPERATIONS.START, VM_OPERATIONS.SNAPSHOT])).toBe(true)
  })

  it('returns false when none of the current operations match', () => {
    const vm = createVm({ current_operations: { 'task-1': VM_OPERATIONS.CLONE } })

    expect(isVmOperationPending(vm, [VM_OPERATIONS.START, VM_OPERATIONS.SNAPSHOT])).toBe(false)
  })

  it('returns false when there are no current operations', () => {
    const vm = createVm({ current_operations: {} })

    expect(isVmOperationPending(vm, VM_OPERATIONS.START)).toBe(false)
  })
})

describe('getVmPendingPowerStateOperation', () => {
  it('returns the pending operation that changes the power state, ignoring the other ones', () => {
    const vm = createVm({
      current_operations: { 'task-1': VM_OPERATIONS.SNAPSHOT, 'task-2': VM_OPERATIONS.HARD_REBOOT },
    })

    expect(getVmPendingPowerStateOperation(vm)).toBe(VM_OPERATIONS.HARD_REBOOT)
  })

  it('returns undefined while only an operation that does not change the power state is pending', () => {
    const vm = createVm({ current_operations: { 'task-1': VM_OPERATIONS.SNAPSHOT } })

    expect(getVmPendingPowerStateOperation(vm)).toBeUndefined()
  })
})

describe('getVmIcon', () => {
  it('falls back to the unknown VM icon when no VM is provided', () => {
    expect(getVmIcon(undefined)).toBe(objectIcon('vm', 'unknown'))
  })

  it('picks the icon matching the VM power state', () => {
    const vm = createVm({ power_state: VM_POWER_STATE.HALTED, current_operations: {} })

    expect(getVmIcon(vm)).toBe(objectIcon('vm', 'halted'))
  })

  it('picks the busy icon while the VM power state is changing', () => {
    const vm = createVm({
      power_state: VM_POWER_STATE.RUNNING,
      current_operations: { 'task-1': VM_OPERATIONS.SHUTDOWN },
    })

    expect(getVmIcon(vm)).toBe(objectIcon('vm', 'busy'))
  })

  it('keeps the power state icon while an operation that does not change the power state is pending', () => {
    const vm = createVm({
      power_state: VM_POWER_STATE.RUNNING,
      current_operations: { 'task-1': VM_OPERATIONS.SNAPSHOT },
    })

    expect(getVmIcon(vm)).toBe(objectIcon('vm', 'running'))
  })
})

describe('areVmsOperationPending', () => {
  it('returns true when at least one VM has a pending operation', () => {
    const idleVm = createVm({ current_operations: {} })
    const snapshottingVm = createVm({ current_operations: { 'task-1': VM_OPERATIONS.SNAPSHOT } })

    expect(areVmsOperationPending([idleVm, snapshottingVm], VM_OPERATIONS.SNAPSHOT)).toBe(true)
  })

  it('returns false when no VM has a pending operation', () => {
    const idleVm = createVm({ current_operations: {} })
    const otherVm = createVm({ current_operations: { 'task-1': VM_OPERATIONS.CLONE } })

    expect(areVmsOperationPending([idleVm, otherVm], VM_OPERATIONS.SNAPSHOT)).toBe(false)
  })
})

describe('getVmsPendingOperation', () => {
  it('returns the first requested operation found among the VMs', () => {
    const idleVm = createVm({ current_operations: {} })
    const snapshottingVm = createVm({ current_operations: { 'task-1': VM_OPERATIONS.SNAPSHOT } })

    expect(getVmsPendingOperation([idleVm, snapshottingVm], [VM_OPERATIONS.START, VM_OPERATIONS.SNAPSHOT])).toBe(
      VM_OPERATIONS.SNAPSHOT
    )
  })

  it('follows the requested order when a VM has several pending operations', () => {
    const busyVm = createVm({ current_operations: { 'task-1': VM_OPERATIONS.SNAPSHOT, 'task-2': VM_OPERATIONS.CLONE } })

    expect(getVmsPendingOperation([busyVm], [VM_OPERATIONS.CLONE, VM_OPERATIONS.SNAPSHOT])).toBe(VM_OPERATIONS.CLONE)
  })

  it('stops at the first VM having a pending operation', () => {
    const cloningVm = createVm({ current_operations: { 'task-1': VM_OPERATIONS.CLONE } })
    const snapshottingVm = createVm({ current_operations: { 'task-2': VM_OPERATIONS.SNAPSHOT } })

    expect(getVmsPendingOperation([cloningVm, snapshottingVm], [VM_OPERATIONS.SNAPSHOT, VM_OPERATIONS.CLONE])).toBe(
      VM_OPERATIONS.CLONE
    )
  })

  it('returns undefined when no VM has any of the requested operations pending', () => {
    const idleVm = createVm({ current_operations: {} })

    expect(getVmsPendingOperation([idleVm], VM_OPERATIONS.SNAPSHOT)).toBeUndefined()
  })
})

describe('areAllVmsAllowingOperation', () => {
  it('returns true when every VM allows the operation', () => {
    const runningVm = createVm({ power_state: VM_POWER_STATE.RUNNING })
    const pausedVm = createVm({ power_state: VM_POWER_STATE.PAUSED })

    expect(areAllVmsAllowingOperation([runningVm, pausedVm], VM_OPERATIONS.CLEAN_REBOOT)).toBe(true)
  })

  it('returns false when at least one VM does not allow the operation', () => {
    const runningVm = createVm({ power_state: VM_POWER_STATE.RUNNING })
    const haltedVm = createVm({ power_state: VM_POWER_STATE.HALTED })

    expect(areAllVmsAllowingOperation([runningVm, haltedVm], VM_OPERATIONS.CLEAN_SHUTDOWN)).toBe(false)
  })
})

describe('notAllVmsAllowingOperation', () => {
  it('returns false when every VM allows the operation', () => {
    const runningVm = createVm({ power_state: VM_POWER_STATE.RUNNING })

    expect(notAllVmsAllowingOperation([runningVm], VM_OPERATIONS.CLEAN_SHUTDOWN)).toBe(false)
  })

  it('returns true when at least one VM does not allow the operation', () => {
    const runningVm = createVm({ power_state: VM_POWER_STATE.RUNNING })
    const haltedVm = createVm({ power_state: VM_POWER_STATE.HALTED })

    expect(notAllVmsAllowingOperation([runningVm, haltedVm], VM_OPERATIONS.CLEAN_SHUTDOWN)).toBe(true)
  })
})

describe('isVmAllowingOperation', () => {
  it('allows an operation from one of its power states', () => {
    expect(isVmAllowingOperation(createVm({ power_state: VM_POWER_STATE.PAUSED }), VM_OPERATIONS.CLEAN_REBOOT)).toBe(
      true
    )
  })

  it('forbids an operation from another power state', () => {
    expect(isVmAllowingOperation(createVm({ power_state: VM_POWER_STATE.HALTED }), VM_OPERATIONS.CLEAN_REBOOT)).toBe(
      false
    )
  })
})

describe('getVmsAllowingOperation', () => {
  it('keeps only the VMs in a power state allowing the operation', () => {
    const runningVm = createVm({ id: 'vm-running' as FrontXoVm['id'], power_state: VM_POWER_STATE.RUNNING })
    const pausedVm = createVm({ id: 'vm-paused' as FrontXoVm['id'], power_state: VM_POWER_STATE.PAUSED })
    const haltedVm = createVm({ id: 'vm-halted' as FrontXoVm['id'], power_state: VM_POWER_STATE.HALTED })

    expect(getVmsAllowingOperation([runningVm, pausedVm, haltedVm], VM_OPERATIONS.CLEAN_REBOOT)).toEqual([
      runningVm,
      pausedVm,
    ])
    expect(getVmsAllowingOperation([runningVm, pausedVm, haltedVm], VM_OPERATIONS.START)).toEqual([haltedVm])
  })
})

describe('isVmRunning', () => {
  it('is running when the power state is Running', () => {
    expect(isVmRunning(createVm({ power_state: VM_POWER_STATE.RUNNING }))).toBe(true)
  })

  it.each([VM_POWER_STATE.PAUSED, VM_POWER_STATE.SUSPENDED, VM_POWER_STATE.HALTED])(
    'is not running when the power state is %s',
    powerState => {
      expect(isVmRunning(createVm({ power_state: powerState }))).toBe(false)
    }
  )
})

describe('isVmInactive', () => {
  it.each([VM_POWER_STATE.HALTED, VM_POWER_STATE.SUSPENDED])('is inactive when the power state is %s', powerState => {
    expect(isVmInactive(createVm({ power_state: powerState }))).toBe(true)
  })

  it.each([VM_POWER_STATE.RUNNING, VM_POWER_STATE.PAUSED])('is not inactive when the power state is %s', powerState => {
    expect(isVmInactive(createVm({ power_state: powerState }))).toBe(false)
  })
})

describe('hasVmGuestTools', () => {
  it('requires both the management agent and the PV drivers', () => {
    expect(hasVmGuestTools(createVm({ managementAgentDetected: true, pvDriversDetected: true }))).toBe(true)
    expect(hasVmGuestTools(createVm({ managementAgentDetected: false, pvDriversDetected: true }))).toBe(false)
    expect(hasVmGuestTools(createVm({ managementAgentDetected: true, pvDriversDetected: false }))).toBe(false)
  })
})

describe('isVmMissingGuestToolsFor', () => {
  it('flags a clean operation on a VM without guest tools', () => {
    expect(isVmMissingGuestToolsFor(createVm({ pvDriversDetected: false }), VM_OPERATIONS.CLEAN_SHUTDOWN)).toBe(true)
  })

  it('does not flag a clean operation on a VM with guest tools', () => {
    expect(isVmMissingGuestToolsFor(createVm(), VM_OPERATIONS.CLEAN_SHUTDOWN)).toBe(false)
  })

  it('does not flag an operation that does not need guest tools', () => {
    expect(isVmMissingGuestToolsFor(createVm({ pvDriversDetected: false }), VM_OPERATIONS.HARD_SHUTDOWN)).toBe(false)
  })
})

describe('getVmSkipReason', () => {
  const blockedShutdown = { clean_shutdown: 'Protected' } as FrontXoVm['blockedOperations']

  it('keeps a VM able to run the operation', () => {
    expect(getVmSkipReason(createVm(), VM_OPERATIONS.CLEAN_SHUTDOWN)).toBeUndefined()
  })

  it('skips a VM whose power state does not allow the operation', () => {
    const haltedVm = createVm({ power_state: VM_POWER_STATE.HALTED })

    expect(getVmSkipReason(haltedVm, VM_OPERATIONS.CLEAN_SHUTDOWN)).toBe('power-state')
  })

  it('skips a VM protected against the operation', () => {
    expect(getVmSkipReason(createVm({ blockedOperations: blockedShutdown }), VM_OPERATIONS.CLEAN_SHUTDOWN)).toBe(
      'blocked'
    )
  })

  it('ignores the protection of another operation', () => {
    expect(
      getVmSkipReason(createVm({ blockedOperations: blockedShutdown }), VM_OPERATIONS.HARD_SHUTDOWN)
    ).toBeUndefined()
  })

  it('skips a VM missing the guest tools the operation needs', () => {
    expect(getVmSkipReason(createVm({ pvDriversDetected: false }), VM_OPERATIONS.CLEAN_SHUTDOWN)).toBe('guest-tools')
  })

  it('reports the power state first, then the protection, then the guest tools', () => {
    const haltedProtectedVm = createVm({
      power_state: VM_POWER_STATE.HALTED,
      blockedOperations: blockedShutdown,
      pvDriversDetected: false,
    })
    const protectedVmWithoutGuestTools = createVm({ blockedOperations: blockedShutdown, pvDriversDetected: false })

    expect(getVmSkipReason(haltedProtectedVm, VM_OPERATIONS.CLEAN_SHUTDOWN)).toBe('power-state')
    expect(getVmSkipReason(protectedVmWithoutGuestTools, VM_OPERATIONS.CLEAN_SHUTDOWN)).toBe('blocked')
  })
})

describe('getVmIpAddresses', () => {
  it('returns the addresses sorted alphabetically', () => {
    const vm = createVm({ addresses: { '0/ipv4/0': '10.0.0.2', '0/ipv4/1': '10.0.0.1' } })

    expect(getVmIpAddresses(vm)).toEqual(['10.0.0.1', '10.0.0.2'])
  })

  it('returns an empty array when the VM has no addresses', () => {
    const vm = createVm({ addresses: undefined })

    expect(getVmIpAddresses(vm)).toEqual([])
  })
})

describe('extractVmHostId', () => {
  it('returns the container id when the VM runs on a host', () => {
    const vm = createVm({
      $container: 'host-1' as FrontXoVm['$container'],
      $pool: 'pool-1' as FrontXoVm['$pool'],
    })

    expect(extractVmHostId(vm)).toBe('host-1')
  })

  it('returns undefined when the container is the pool', () => {
    const vm = createVm({
      $container: 'pool-789' as FrontXoVm['$container'],
      $pool: 'pool-789' as FrontXoVm['$pool'],
    })

    expect(extractVmHostId(vm)).toBeUndefined()
  })
})

describe('getVmContainerVmsRoute', () => {
  it('leads to the VMs of the host the VM runs on', () => {
    const vm = createVm({
      $container: 'host-1' as FrontXoVm['$container'],
      $pool: 'pool-1' as FrontXoVm['$pool'],
    })

    expect(getVmContainerVmsRoute(vm)).toEqual({ name: '/host/[id]/vms', params: { id: 'host-1' } })
  })

  it('leads to the VMs of its pool when the VM runs on no host', () => {
    const vm = createVm({
      $container: 'pool-1' as FrontXoVm['$container'],
      $pool: 'pool-1' as FrontXoVm['$pool'],
    })

    expect(getVmContainerVmsRoute(vm)).toEqual({ name: '/pool/[id]/vms', params: { id: 'pool-1' } })
  })
})

describe('getVmQuickActions', () => {
  it.each([
    [VM_POWER_STATE.RUNNING, ['shutdown', 'reboot', 'migrate', 'snapshot']],
    [VM_POWER_STATE.HALTED, ['start', 'migrate', 'snapshot']],
    [VM_POWER_STATE.PAUSED, ['unpause', 'migrate', 'snapshot']],
    [VM_POWER_STATE.SUSPENDED, ['resume', 'migrate', 'snapshot']],
  ])('lists the quick actions of a %s VM, in order', (powerState, expected) => {
    expect(getVmQuickActions(createVm({ power_state: powerState }))).toEqual(expected)
  })

  it('replaces the clean shutdown and reboot by the forced ones when the VM has no guest tools', () => {
    expect(getVmQuickActions(createVm({ managementAgentDetected: false }))).toEqual([
      'force-shutdown',
      'force-reboot',
      'migrate',
      'snapshot',
    ])
  })
})
