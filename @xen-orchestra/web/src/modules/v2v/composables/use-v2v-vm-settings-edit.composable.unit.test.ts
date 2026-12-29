import { useV2vVmSettingsEdit } from '@/modules/v2v/composables/use-v2v-vm-settings-edit.composable.ts'
import type { V2vVmOverrides } from '@/modules/v2v/types/v2v-migration-list.type.ts'
import { overlayMock, mockOverlay } from '@/test/mock-overlay.ts'
import { mountV2vVmMapping, readV2vStoredListVm } from '@/test/mount-v2v-vm-mapping.ts'
import {
  V2V_DEBIAN_TEMPLATE,
  V2V_DISK_OVERRIDES,
  V2V_MAPPED_VM,
  V2V_MAPPING_INVENTORY,
} from '@/test/v2v-mapping-fixtures.ts'
import { V2V_PLATFORM } from '@vates/types'

type OverlayOptions = {
  events: {
    onConfirm: (overrides: V2vVmOverrides) => unknown
    onCancel: true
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

    return { ...useV2vVmSettingsEdit(V2V_MAPPED_VM, { list, updateVm }), list: list() }
  })

  return { result, updateVm }
}

describe('editVmSettings', () => {
  it('opens the drawer with the VM, its list, the inventory and the platform of the connected source', () => {
    const { result } = mountVmSettingsEdit()

    result.editVmSettings()

    expect(overlayMock.getOverlay().open).toHaveBeenCalledWith({
      props: {
        vm: V2V_MAPPED_VM,
        list: result.list,
        inventory: V2V_MAPPING_INVENTORY,
        platform: V2V_PLATFORM.VMWARE,
      },
    })
  })

  it('closes the drawer when it is cancelled', () => {
    mountVmSettingsEdit()

    expect(overlayMock.getOverlay<OverlayOptions>().events.onCancel).toBe(true)
  })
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
