import type { FrontXoVbd } from '@/modules/vbd/remote-resources/use-xo-vbd-collection.ts'
import { useXoVmVbdsUtils } from '@/modules/vm/composables/xo-vm-vbd-utils.composable.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createVbd } from '@/test/create-vbd.ts'
import { createVm } from '@/test/create-vm.ts'
import { vmDeviceCollectionsMock, mockXoVmDeviceCollections } from '@/test/mock-xo-vm-device-collections.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { seedVmDisks } from '@/test/seed-vm-disks.ts'
import { ref } from 'vue'

mockXoVmDeviceCollections('vbd')

beforeEach(() => {
  vmDeviceCollectionsMock.reset()
})

describe('notCdDriveVbds', () => {
  it('filters out the CD-drive VBDs', () => {
    const vm = createVm({ $VBDs: seedVmDisks([{ vbd: { is_cd_drive: false } }, { vbd: { is_cd_drive: true } }]) })

    const { wrapper } = mountComposable(() => useXoVmVbdsUtils(vm))

    expect(wrapper.vm.notCdDriveVbds).toHaveLength(1)
    expect(wrapper.vm.notCdDriveVbds[0].is_cd_drive).toBe(false)
  })

  it('reacts to changes of the source VM', () => {
    vmDeviceCollectionsMock.vbds.value = [
      createVbd({ id: 'vbd-disk' as FrontXoVbd['id'], is_cd_drive: false }),
      createVbd({ id: 'vbd-cd' as FrontXoVbd['id'], is_cd_drive: true }),
    ]

    const vm = ref(createVm({ $VBDs: ['vbd-disk'] as FrontXoVm['$VBDs'] }))
    const { wrapper } = mountComposable(() => useXoVmVbdsUtils(vm))

    expect(wrapper.vm.notCdDriveVbds).toHaveLength(1)

    vm.value = createVm({ $VBDs: ['vbd-cd'] as FrontXoVm['$VBDs'] })

    expect(wrapper.vm.notCdDriveVbds).toHaveLength(0)
  })
})

describe('cdDriveVbds', () => {
  it('keeps only the CD-drive VBDs', () => {
    const vm = createVm({ $VBDs: seedVmDisks([{ vbd: { is_cd_drive: false } }, { vbd: { is_cd_drive: true } }]) })

    const { wrapper } = mountComposable(() => useXoVmVbdsUtils(vm))

    expect(wrapper.vm.cdDriveVbds).toHaveLength(1)
    expect(wrapper.vm.cdDriveVbds[0].is_cd_drive).toBe(true)
  })
})

describe('areVmVbdsReady', () => {
  it('waits for the VM, even if the collection is ready', () => {
    const vm = ref<FrontXoVm>()
    const { wrapper } = mountComposable(() => useXoVmVbdsUtils(vm))

    expect(wrapper.vm.areVmVbdsReady).toBe(false)
    expect(wrapper.vm.cdDriveVbds).toHaveLength(0)
    expect(wrapper.vm.notCdDriveVbds).toHaveLength(0)

    vm.value = createVm({ $VBDs: [] })
    expect(wrapper.vm.areVmVbdsReady).toBe(true)
  })

  it('waits for the collection to be ready', () => {
    vmDeviceCollectionsMock.areVbdsReady.value = false
    const { wrapper } = mountComposable(() => useXoVmVbdsUtils(createVm({ $VBDs: [] })))

    expect(wrapper.vm.areVmVbdsReady).toBe(false)
    vmDeviceCollectionsMock.areVbdsReady.value = true
    expect(wrapper.vm.areVmVbdsReady).toBe(true)
  })

  it('waits for every VBD of the VM to be loaded', () => {
    const vm = createVm({ $VBDs: seedVmDisks([{}, {}]) })
    const { wrapper } = mountComposable(() => useXoVmVbdsUtils(vm))

    seedVmDisks([{}])
    expect(wrapper.vm.areVmVbdsReady).toBe(false)
    seedVmDisks([{}, {}])
    expect(wrapper.vm.areVmVbdsReady).toBe(true)
  })
})
