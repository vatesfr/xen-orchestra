import { useXoaVm } from '@/modules/appliance/composables/use-xoa-vm.composable.ts'
import { useXoaAppliance } from '@/modules/appliance/remote-resources/use-xoa-appliance.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createVm } from '@/test/create-vm.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { ref } from 'vue'

const appliance = mockedExport(useXoaAppliance)

const XOA_VM = createVm({ id: 'xoa-vm' as FrontXoVm['id'] })

const xoaVmId = ref<FrontXoVm['id'] | undefined>()

mockXoVmCollection()

beforeEach(() => {
  xoaVmId.value = XOA_VM.id
  appliance.mockReturnValue({ xoaVmId })

  vmCollectionMock.reset()
  vmCollectionMock.vms.value = [createVm(), XOA_VM]
})

function mountXoaVm() {
  return mountComposable(() => useXoaVm()).wrapper.vm
}

describe('xoaVm', () => {
  it('is the VM given by the appliance', () => {
    expect(mountXoaVm().xoaVm).toEqual(XOA_VM)
  })

  it('is undefined when the appliance gives no VM', () => {
    xoaVmId.value = undefined

    expect(mountXoaVm().xoaVm).toBeUndefined()
  })

  it('is undefined when the VM given by the appliance is unknown', () => {
    xoaVmId.value = 'unknown-vm' as FrontXoVm['id']

    expect(mountXoaVm().xoaVm).toBeUndefined()
  })
})
