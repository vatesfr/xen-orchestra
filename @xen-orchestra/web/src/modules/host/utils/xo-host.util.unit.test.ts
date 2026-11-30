import {
  getHostCoreSocketInfo,
  getHostIcon,
  getHostPendingOperation,
  getHostQuickActions,
  getHostManufacturerInfo,
  getHostRamProvisioning,
  getHostSmartRebootVmOperation,
  getHostState,
  isHostOperationPending,
} from '@/modules/host/utils/xo-host.util.ts'
import { createHost } from '@/test/create-host.ts'
import { createVm } from '@/test/create-vm.ts'
import { objectIcon } from '@core/icons'
import { formatSizeRaw } from '@core/utils/size.util.ts'
import { HOST_ALLOWED_OPERATIONS, HOST_POWER_STATE, VM_OPERATIONS } from '@vates/types'

describe('isHostOperationPending', () => {
  it('matches a single operation', () => {
    const host = createHost({ current_operations: { 'task-1': HOST_ALLOWED_OPERATIONS.REBOOT } })

    expect(isHostOperationPending(host, HOST_ALLOWED_OPERATIONS.REBOOT)).toBe(true)
  })

  it('matches when given an array of operations', () => {
    const host = createHost({ current_operations: { 'task-1': HOST_ALLOWED_OPERATIONS.SHUTDOWN } })

    expect(isHostOperationPending(host, [HOST_ALLOWED_OPERATIONS.REBOOT, HOST_ALLOWED_OPERATIONS.SHUTDOWN])).toBe(true)
  })

  it('returns false when none of the current operations match', () => {
    const host = createHost({ current_operations: { 'task-1': HOST_ALLOWED_OPERATIONS.ENABLE } })

    expect(isHostOperationPending(host, [HOST_ALLOWED_OPERATIONS.REBOOT, HOST_ALLOWED_OPERATIONS.SHUTDOWN])).toBe(false)
  })

  it('returns false when there are no current operations', () => {
    const host = createHost({ current_operations: {} })

    expect(isHostOperationPending(host, HOST_ALLOWED_OPERATIONS.REBOOT)).toBe(false)
  })
})

describe('getHostPendingOperation', () => {
  const host = createHost({
    current_operations: { 'task-1': HOST_ALLOWED_OPERATIONS.REBOOT, 'task-2': HOST_ALLOWED_OPERATIONS.SHUTDOWN },
  })

  it.each([
    ['a single operation that is pending', HOST_ALLOWED_OPERATIONS.REBOOT, HOST_ALLOWED_OPERATIONS.REBOOT],
    [
      'the first given operation that is pending',
      [HOST_ALLOWED_OPERATIONS.ENABLE, HOST_ALLOWED_OPERATIONS.SHUTDOWN, HOST_ALLOWED_OPERATIONS.REBOOT],
      HOST_ALLOWED_OPERATIONS.SHUTDOWN,
    ],
    ['undefined when none of the given operations is pending', [HOST_ALLOWED_OPERATIONS.ENABLE], undefined],
  ])('returns %s', (_, operations, expected) => {
    expect(getHostPendingOperation(host, operations)).toBe(expected)
  })
})

describe('getHostSmartRebootVmOperation', () => {
  const residentVms = [
    createVm({ current_operations: { 'task-1': VM_OPERATIONS.SNAPSHOT } }),
    createVm({ current_operations: { 'task-2': VM_OPERATIONS.SUSPEND } }),
  ]

  it('returns the operation suspending a resident VM once the host is disabled', () => {
    expect(getHostSmartRebootVmOperation(createHost({ enabled: false }), residentVms)).toBe(VM_OPERATIONS.SUSPEND)
  })

  it('returns undefined while the host is enabled', () => {
    expect(getHostSmartRebootVmOperation(createHost({ enabled: true }), residentVms)).toBeUndefined()
  })

  it('returns undefined when no resident VM is being suspended or shut down', () => {
    expect(getHostSmartRebootVmOperation(createHost({ enabled: false }), residentVms.slice(0, 1))).toBeUndefined()
  })
})

describe('getHostState', () => {
  it.each([
    ['a running host as running', { power_state: HOST_POWER_STATE.RUNNING, enabled: true }, 'running'],
    [
      'a running host that is not enabled as disabled',
      { power_state: HOST_POWER_STATE.RUNNING, enabled: false },
      'disabled',
    ],
    [
      'a halted host as halted even when it is not enabled',
      { power_state: HOST_POWER_STATE.HALTED, enabled: false },
      'halted',
    ],
    ['an unknown power state as unknown', { power_state: HOST_POWER_STATE.UNKNOWN, enabled: true }, 'unknown'],
    [
      'an unknown power state as unknown even when the host is not enabled',
      { power_state: HOST_POWER_STATE.UNKNOWN, enabled: false },
      'unknown',
    ],
  ])('reports %s', (_, overrides, expected) => {
    expect(getHostState(createHost(overrides))).toBe(expected)
  })

  it('reports a missing host as unknown', () => {
    expect(getHostState(undefined)).toBe('unknown')
  })
})

describe('getHostCoreSocketInfo', () => {
  it.each([
    ['formats the core count with its socket count', { cores: 8, sockets: 2 }, '8 (2)'],
    ['falls back to zero for missing core and socket counts', {}, '0 (0)'],
  ])('%s', (_, cpus, expected) => {
    expect(getHostCoreSocketInfo(createHost({ cpus }))).toBe(expected)
  })
})

describe('getHostManufacturerInfo', () => {
  it.each([
    [
      'combines the manufacturer with the product name in parentheses',
      { 'system-manufacturer': 'Dell Inc.', 'system-product-name': 'PowerEdge R740' },
      'Dell Inc. (PowerEdge R740)',
    ],
    [
      'returns only the manufacturer when there is no product name',
      { 'system-manufacturer': 'Dell Inc.' },
      'Dell Inc.',
    ],
    ['returns an empty string when the bios strings are missing', {}, ''],
  ])('%s', (_, biosStrings, expected) => {
    expect(getHostManufacturerInfo(createHost({ bios_strings: biosStrings }))).toBe(expected)
  })
})

describe('getHostRamProvisioning', () => {
  it('formats total, used and free memory sizes', () => {
    const size = 8 * 1024 ** 3
    const usage = 3 * 1024 ** 3
    const host = createHost({ memory: { size, usage } })

    expect(getHostRamProvisioning(host)).toEqual({
      total: formatSizeRaw(size, 0),
      used: formatSizeRaw(usage, 0),
      free: formatSizeRaw(size - usage, 0),
    })
  })

  it('reports zero free memory when the host is fully used', () => {
    const size = 4 * 1024 ** 3
    const host = createHost({ memory: { size, usage: size } })

    expect(getHostRamProvisioning(host).free).toEqual(formatSizeRaw(0, 0))
  })
})

describe('getHostIcon', () => {
  it('falls back to the unknown host icon when no host is provided', () => {
    expect(getHostIcon(undefined)).toBe(objectIcon('host', 'unknown'))
  })

  it.each([
    ['the running icon of a running host', { power_state: HOST_POWER_STATE.RUNNING, enabled: true }, 'running'],
    [
      'the disabled icon of a running host that is not enabled',
      { power_state: HOST_POWER_STATE.RUNNING, enabled: false },
      'disabled',
    ],
    ['the halted icon of a halted host', { power_state: HOST_POWER_STATE.HALTED, enabled: false }, 'halted'],
    ['the unknown icon of a host of unknown power state', { power_state: HOST_POWER_STATE.UNKNOWN }, 'unknown'],
    [
      'the busy icon while a running host is changing state',
      {
        power_state: HOST_POWER_STATE.RUNNING,
        enabled: true,
        current_operations: { 'task-1': HOST_ALLOWED_OPERATIONS.REBOOT },
      },
      'busy',
    ],
    [
      'the busy icon while a halted host is powering on',
      { power_state: HOST_POWER_STATE.HALTED, current_operations: { 'task-1': HOST_ALLOWED_OPERATIONS.POWER_ON } },
      'busy',
    ],
    [
      'the state icon of a halted host while an operation of a running host is pending',
      { power_state: HOST_POWER_STATE.HALTED, current_operations: { 'task-1': HOST_ALLOWED_OPERATIONS.REBOOT } },
      'halted',
    ],
    [
      'the state icon while only a VM operation is pending on the host',
      {
        power_state: HOST_POWER_STATE.RUNNING,
        enabled: true,
        current_operations: { 'task-1': HOST_ALLOWED_OPERATIONS.VM_START },
      },
      'running',
    ],
  ] as const)('picks %s', (_, overrides, state) => {
    expect(getHostIcon(createHost(overrides))).toBe(objectIcon('host', state))
  })
})

describe('getHostQuickActions', () => {
  it.each([
    [HOST_POWER_STATE.RUNNING, ['new-vm', 'shutdown', 'reboot']],
    [HOST_POWER_STATE.HALTED, ['new-vm', 'start']],
    [HOST_POWER_STATE.UNKNOWN, ['new-vm', 'start']],
  ])('lists the quick actions of a %s host, in order', (powerState, expected) => {
    expect(getHostQuickActions(createHost({ power_state: powerState }))).toEqual(expected)
  })
})
