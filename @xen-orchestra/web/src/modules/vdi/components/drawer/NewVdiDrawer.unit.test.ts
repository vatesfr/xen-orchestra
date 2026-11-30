import NewVdiDrawer from '@/modules/vdi/components/drawer/NewVdiDrawer.vue'
import { ONE_GB, VDI_SOURCE } from '@/shared/constants.ts'
import { createSr } from '@/test/create-sr.ts'
import { createVm } from '@/test/create-vm.ts'
import { t } from '@/test/i18n.ts'
import { xoCollectionsMock, mockXoCollections } from '@/test/mock-xo-collections.ts'
import { mockXoVmDeviceCollections } from '@/test/mock-xo-vm-device-collections.ts'
import { mountSettled } from '@/test/mount-with-props.ts'
import { itCancelsFromCancelButton, itConfirms, itDoesNotConfirm, itTellsRequiredFields } from '@core-test/drawer.ts'
import { dangerMessage } from '@core-test/field-messages.ts'
import { chooseFieldOption, fillField } from '@core-test/find-input-labels.ts'

mockXoCollections('pool', 'host', 'sr', 'pbd')
mockXoVmDeviceCollections('vbd', 'vdi')

const VM = createVm()

const SR = createSr({ $pool: VM.$pool })

beforeEach(() => {
  xoCollectionsMock.srs.value = [SR]
})

function mountDrawer() {
  return mountSettled(NewVdiDrawer, { vm: VM })
}

async function mountFilledDrawer(allocatedSpace = '10') {
  const wrapper = await mountDrawer()
  await chooseFieldOption(wrapper, t('storage-repository'), SR.name_label, { detailed: true })
  await fillField(wrapper, t('vdi-name'), 'VDI')
  await fillField(wrapper, t('allocated-space'), allocatedSpace)

  return wrapper
}

itTellsRequiredFields(mountDrawer)

describe('confirm', () => {
  itDoesNotConfirm('does not confirm an incomplete VDI, and tells what is missing', mountDrawer, {
    [t('storage-repository')]: [dangerMessage(t('sr-required'))],
    [t('vdi-name')]: dangerMessage(t('name-required')),
    [t('allocated-space')]: dangerMessage(t('allocated-space-required')),
  })

  itDoesNotConfirm('does not confirm a VDI without allocated space', () => mountFilledDrawer('0'), {
    [t('allocated-space')]: dangerMessage(t('form:error:minimum', { min: 1 })),
  })

  itConfirms('confirms with the VDI to create on the VM', () => mountFilledDrawer(), {
    source: VDI_SOURCE.EMPTY,
    srId: SR.id,
    name_label: 'VDI',
    virtual_size: 10 * ONE_GB,
    vm: VM.id,
  })
})

itCancelsFromCancelButton(mountDrawer)
