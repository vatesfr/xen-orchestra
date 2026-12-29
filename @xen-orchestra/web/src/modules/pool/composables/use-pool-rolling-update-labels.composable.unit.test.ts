import { usePoolRollingUpdateLabels } from '@/modules/pool/composables/use-pool-rolling-update-labels.composable.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createVm } from '@/test/create-vm.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import type { PoolRollingUpdateRecoveryVmConflict, XoHost, XoVm } from '@vates/types'

mockXoVmCollection()

beforeEach(() => {
  vmCollectionMock.reset()
})

function mountLabels() {
  return mountComposableWithI18n(usePoolRollingUpdateLabels)
}

describe('getCheckLabel', () => {
  it('labels a known check', () => {
    const labels = mountLabels()

    expect(labels.getCheckLabel('pinnedVms')).toBe(labels.t('rolling-update:check:pinned-vms'))
  })

  it('falls back to the id of a check it does not know', () => {
    expect(mountLabels().getCheckLabel('someNewCheck')).toBe('someNewCheck')
  })
})

describe('getItemLabel', () => {
  it('labels an item with its kind and its name', () => {
    const labels = mountLabels()

    expect(labels.getItemLabel({ type: 'haltedPinnedVm', id: 'vm-1', name: 'db' })).toBe(
      `${labels.t('rolling-update:item-type:halted-pinned-vm')} db`
    )
  })

  it('falls back to the id of an item without name', () => {
    const labels = mountLabels()

    expect(labels.getItemLabel({ type: 'schedule', id: 'schedule-1' })).toBe(
      `${labels.t('rolling-update:item-type:schedule')} schedule-1`
    )
  })
})

describe('getOperatorChangeLabel', () => {
  it.each([
    ['enabled', 'disabled', 'rolling-update:operator-change:enabled'],
    ['missing', 'present', 'rolling-update:operator-change:missing'],
  ] as const)('labels an operator change observed as %s', (observed, expected, key) => {
    const labels = mountLabels()

    const change = { type: 'ha', id: 'pool-789', name: 'HA', expected, observed } as const

    expect(labels.getOperatorChangeLabel(change)).toBe(labels.t(key, { item: labels.getItemLabel(change) }))
  })
})

describe('getVmConflictLabel', () => {
  const conflict = {
    vmId: 'vm-1' as XoVm['id'],
    vmName: 'db',
    hostId: 'host-1' as XoHost['id'],
  }

  it.each([
    ['stopped', 'rolling-update:vm-conflict:stopped'],
    ['deleted', 'rolling-update:vm-conflict:deleted'],
    ['migration-failed', 'rolling-update:vm-conflict:migration-failed'],
  ] as const)('labels a VM %s during the update', (reason, key) => {
    const labels = mountLabels()

    expect(labels.getVmConflictLabel({ ...conflict, reason }, 'host one')).toBe(
      labels.t(key, { vm: 'db', host: 'host one' })
    )
  })

  it('falls back to the id of a VM without name', () => {
    const labels = mountLabels()

    const unnamedConflict: PoolRollingUpdateRecoveryVmConflict = { ...conflict, vmName: undefined, reason: 'deleted' }

    expect(labels.getVmConflictLabel(unnamedConflict, 'host one')).toBe(
      labels.t('rolling-update:vm-conflict:deleted', { vm: 'vm-1', host: 'host one' })
    )
  })
})

describe('getReasonLabel', () => {
  it('explains a known XAPI code, and keeps the code', () => {
    const labels = mountLabels()

    expect(labels.getReasonLabel('VM_REQUIRES_SR')).toBe(
      `${labels.t('rolling-update:reason:vm-requires-sr')} (VM_REQUIRES_SR)`
    )
  })

  it('falls back to the code when it is not known', () => {
    expect(mountLabels().getReasonLabel('SOME_NEW_CODE')).toBe('SOME_NEW_CODE')
  })
})

describe('getErrorSummary', () => {
  it('explains why a host cannot be evacuated', () => {
    const labels = mountLabels()

    const error = {
      code: 'CANNOT_EVACUATE_HOST',
      params: ['VM_REQUIRES_SR', 'OpaqueRef:vm', 'OpaqueRef:sr'],
      message: 'CANNOT_EVACUATE_HOST(VM_REQUIRES_SR, OpaqueRef:vm, OpaqueRef:sr)',
      stack: 'XapiError: CANNOT_EVACUATE_HOST\n    at somewhere',
    }

    expect(labels.getErrorSummary(error)).toBe(
      labels.t('rolling-update:error:cannot-evacuate-host', { reason: labels.getReasonLabel('VM_REQUIRES_SR') })
    )
  })

  it('names the VMs whose hvm_serial is refused during the run, by their id when they are unknown', () => {
    vmCollectionMock.vms.value = [createVm({ id: 'vm-1' as FrontXoVm['id'], name_label: 'My VM' })]

    const labels = mountLabels()

    const error = {
      code: 10,
      message: 'incorrect state',
      data: { property: 'vmsInvalidHvmSerial', expected: [], actual: [{ id: 'vm-1' }, { id: 'vm-2' }] },
    }

    expect(labels.getErrorSummary(error)).toBe(`${labels.getCheckLabel('vmsInvalidHvmSerial')} (My VM, vm-2)`)
  })

  it('is the message of any other error, without its stack', () => {
    expect(
      mountLabels().getErrorSummary({ message: 'connection lost', stack: 'Error: connection lost\n    at x' })
    ).toBe('connection lost')
  })

  it('is the first line of a message which holds the output of a command', () => {
    const error = {
      code: '1',
      message:
        "1(Command ['yum', 'update', '-y'] failed with code: 1, stdout: 'Loaded plugins: fastestmirror\nResolving Dependencies\n--> Running transaction check'",
    }

    expect(mountLabels().getErrorSummary(error)).toBe(
      "1(Command ['yum', 'update', '-y'] failed with code: 1, stdout: 'Loaded plugins: fastestmirror"
    )
  })

  it('falls back to the code, then to a generic label', () => {
    const labels = mountLabels()

    expect(labels.getErrorSummary({ code: 'HOST_OFFLINE' })).toBe('HOST_OFFLINE')
    expect(labels.getErrorSummary({})).toBe(labels.t('error'))
  })
})
