import VmDuplicateDrawer from '@/modules/vm/components/drawer/VmDuplicateDrawer.vue'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createSr } from '@/test/create-sr.ts'
import { createVm } from '@/test/create-vm.ts'
import { t } from '@/test/i18n.ts'
import { xoCollectionsMock, mockXoCollections } from '@/test/mock-xo-collections.ts'
import { mountSettled } from '@/test/mount-with-props.ts'
import { itCancelsFromCancelButton, itConfirms, itDoesNotConfirm, itTellsRequiredFields } from '@core-test/drawer.ts'
import { dangerMessage } from '@core-test/field-messages.ts'
import { chooseFieldOption, fillField } from '@core-test/find-input-labels.ts'
import { VM_POWER_STATE } from '@vates/types'

mockXoCollections('pool', 'host', 'sr', 'pbd')

// A running VM can only be fully copied, on a storage repository to pick
const VM = createVm({ power_state: VM_POWER_STATE.RUNNING })

const HALTED_VM = createVm({ power_state: VM_POWER_STATE.HALTED })

const SR = createSr()

beforeEach(() => {
  xoCollectionsMock.reset()
  xoCollectionsMock.srs.value = [SR]
})

function mountDrawer(vm: FrontXoVm = VM) {
  return mountSettled(VmDuplicateDrawer, { vm })
}

async function mountDrawerOnSr() {
  const wrapper = await mountDrawer()
  // An SR option shows its free space and location after its name
  await chooseFieldOption(wrapper, t('storage-repository'), SR.name_label, { detailed: true })

  return wrapper
}

async function mountUnnamedDrawer() {
  const wrapper = await mountDrawerOnSr()
  await fillField(wrapper, t('vm-name'), '')

  return wrapper
}

itTellsRequiredFields(mountDrawer)

describe('confirm', () => {
  itDoesNotConfirm('does not confirm a full copy without a storage repository', mountDrawer, {
    [t('storage-repository')]: dangerMessage(t('sr-required')),
  })

  itDoesNotConfirm('does not confirm a copy without a name', mountUnnamedDrawer, {
    [t('vm-name')]: dangerMessage(t('vm-name-required')),
  })

  itConfirms('confirms with the full copy of the VM on the storage repository', mountDrawerOnSr, {
    name_label: `${VM.name_label}_COPY`,
    srId: SR.id,
  })

  itConfirms('confirms with the fast clone of a halted VM', () => mountDrawer(HALTED_VM), {
    name_label: `${HALTED_VM.name_label}_COPY`,
    fast: true,
  })
})

itCancelsFromCancelButton(mountDrawer)
