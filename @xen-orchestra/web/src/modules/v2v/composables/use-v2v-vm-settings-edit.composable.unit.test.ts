import { useV2vVmSettingsEdit } from '@/modules/v2v/composables/use-v2v-vm-settings-edit.composable.ts'
import type { V2vVmOverrides } from '@/modules/v2v/types/v2v-migration-list.type.ts'
import { itClosesDrawerOnCancel, itOpensDrawer } from '@/test/drawer-job.ts'
import { overlayMock, mockOverlay } from '@/test/mock-overlay.ts'
import { createV2vVmMappingList, mountV2vVmMapping, readV2vStoredListVm } from '@/test/mount-v2v-vm-mapping.ts'
import {
  V2V_DEBIAN_TEMPLATE,
  V2V_DISK_OVERRIDES,
  V2V_MAPPED_VM,
  V2V_MAPPING_INVENTORY,
} from '@/test/v2v-mapping-fixtures.ts'

type OverlayOptions = {
  events: {
    onConfirm: (overrides: V2vVmOverrides) => unknown
  }
}

mockOverlay()

beforeEach(() => {
  overlayMock.reset()
})

function mountVmSettingsEdit() {
  const updateVm = vi.fn()

  const result = mountV2vVmMapping((migrationList, list) => {
    updateVm.mockImplementation(migrationList.updateVm)

    return useV2vVmSettingsEdit(V2V_MAPPED_VM, { list, updateVm })
  })

  return { result, updateVm }
}

describe('editVmSettings', () => {
  itOpensDrawer('opens the drawer with the VM, its list and the inventory of the connected source', {
    open: () => mountVmSettingsEdit().result.editVmSettings(),
    props: { vm: V2V_MAPPED_VM, list: createV2vVmMappingList(), inventory: V2V_MAPPING_INVENTORY },
  })

  itClosesDrawerOnCancel(mountVmSettingsEdit)
})

describe('onConfirm', () => {
  it('stores the confirmed overrides as the whole settings of the VM, then closes the drawer', () => {
    const { updateVm } = mountVmSettingsEdit()
    const overrides: V2vVmOverrides = { disks: V2V_DISK_OVERRIDES, template: V2V_DEBIAN_TEMPLATE.id }

    const response = overlayMock.getOverlay<OverlayOptions>().events.onConfirm(overrides)

    expect(updateVm).toHaveBeenCalledOnce()
    expect(readV2vStoredListVm()).toStrictEqual({ id: V2V_MAPPED_VM.id, ...overrides })
    expect(response).toBeUndefined()
  })
})
