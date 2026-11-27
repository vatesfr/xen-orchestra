import VdiAttachDrawer from '@/modules/vdi/components/drawer/VdiAttachDrawer.vue'
import { createSr } from '@/test/create-sr.ts'
import { createVdi } from '@/test/create-vdi.ts'
import { createVm } from '@/test/create-vm.ts'
import { t } from '@/test/i18n.ts'
import { xoCollectionsMock, mockXoCollections } from '@/test/mock-xo-collections.ts'
import { mockXoVmDeviceCollections, vmDeviceCollectionsMock } from '@/test/mock-xo-vm-device-collections.ts'
import { mountSettled } from '@/test/mount-with-props.ts'
import { itCancelsFromCancelButton, itConfirms, itDoesNotConfirm, itTellsRequiredFields } from '@core-test/drawer.ts'
import { dangerMessage } from '@core-test/field-messages.ts'
import { getInputWrapper } from '@core-test/find-input-labels.ts'
import { findSelectOptionLabels, openSelect, pickSelectOption } from '@core-test/select.ts'
import { VBD_MODE } from '@vates/types'

mockXoCollections('pool', 'host', 'sr', 'pbd')
mockXoVmDeviceCollections('vbd', 'vdi')

const VM = createVm()

const VDI = createVdi()

const SR = createSr({ id: VDI.$SR, $pool: VM.$pool, VDIs: [VDI.id] })

beforeEach(() => {
  xoCollectionsMock.reset()
  vmDeviceCollectionsMock.reset()
  xoCollectionsMock.srs.value = [SR]
  vmDeviceCollectionsMock.vdis.value = [VDI]
})

function mountDrawer() {
  return mountSettled(VdiAttachDrawer, { vm: VM })
}

async function mountFilledDrawer() {
  const wrapper = await mountDrawer()
  await openSelect(getInputWrapper(wrapper, t('storage-repository')))
  // The only SR of the pool of the VM
  await pickSelectOption(wrapper, findSelectOptionLabels(wrapper)[0])
  await openSelect(getInputWrapper(wrapper, t('vdi')))
  await pickSelectOption(wrapper, VDI.name_label)

  return wrapper
}

itTellsRequiredFields(mountDrawer)

describe('confirm', () => {
  itDoesNotConfirm('does not confirm without a VDI, and tells what is missing', mountDrawer, {
    [t('storage-repository')]: [dangerMessage(t('sr-required'))],
    [t('vdi')]: [dangerMessage(t('vdi-required'))],
  })

  itConfirms('confirms with the VDI to attach to the VM', mountFilledDrawer, {
    VM: VM.id,
    VDI: VDI.id,
    mode: VBD_MODE.RW,
  })
})

itCancelsFromCancelButton(mountDrawer)
