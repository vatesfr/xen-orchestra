import type { FrontXoVbd } from '@/modules/vbd/remote-resources/use-xo-vbd-collection.ts'
import { useVdiPageVbd } from '@/modules/vdi/composables/use-vdi-page-vbd.composable.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createVbd } from '@/test/create-vbd.ts'
import { createVm } from '@/test/create-vm.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { ref } from 'vue'

mockXoVmCollection()

beforeEach(() => {
  vmCollectionMock.reset()
})

// `vm-a` and `vm-b` are VMs; `dom0` is the control domain, which the VM collection does not hold
function seedVms() {
  vmCollectionMock.vms.value = [
    createVm({ id: 'vm-a' as FrontXoVm['id'] }),
    createVm({ id: 'vm-b' as FrontXoVm['id'] }),
  ]
}

function createVmVbd(vmId: string, attached: boolean) {
  return createVbd({ id: `vbd-${vmId}` as FrontXoVbd['id'], VM: vmId as FrontXoVbd['VM'], attached })
}

function findPageVbdId(vbds: FrontXoVbd[], fromVmId?: string) {
  return mountComposable(() => useVdiPageVbd(vbds, fromVmId as FrontXoVm['id'] | undefined)).wrapper.vm.vbd?.id
}

describe('from a VM', () => {
  it('picks the VBD of that VM, even while another VM has the VDI attached', () => {
    seedVms()

    expect(findPageVbdId([createVmVbd('vm-a', true), createVmVbd('vm-b', false)], 'vm-b')).toBe('vbd-vm-b')
  })

  it('picks no VBD when that VM has none', () => {
    seedVms()

    expect(findPageVbdId([createVmVbd('vm-a', true)], 'vm-b')).toBeUndefined()
  })
})

describe('without a VM', () => {
  it('picks the first VBD attached to a VM', () => {
    seedVms()

    expect(findPageVbdId([createVmVbd('vm-a', false), createVmVbd('vm-b', true)])).toBe('vbd-vm-b')
  })

  it('picks the first VBD of a VM when none is attached', () => {
    seedVms()

    expect(findPageVbdId([createVmVbd('vm-a', false), createVmVbd('vm-b', false)])).toBe('vbd-vm-a')
  })

  it('never picks the VBD of the control domain, even attached', () => {
    seedVms()

    expect(findPageVbdId([createVmVbd('dom0', true), createVmVbd('vm-a', false)])).toBe('vbd-vm-a')
  })

  it('picks no VBD when only the control domain has one', () => {
    seedVms()

    expect(findPageVbdId([createVmVbd('dom0', true)])).toBeUndefined()
  })
})

it('follows the VM the page is opened from', () => {
  seedVms()
  const fromVmId = ref<FrontXoVm['id']>('vm-a' as FrontXoVm['id'])
  const vbds = [createVmVbd('vm-a', true), createVmVbd('vm-b', true)]
  const { wrapper } = mountComposable(() => useVdiPageVbd(vbds, fromVmId))

  fromVmId.value = 'vm-b' as FrontXoVm['id']

  expect(wrapper.vm.vbd?.id).toBe('vbd-vm-b')
})
