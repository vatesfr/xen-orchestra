import NewVifDrawer from '@/modules/vif/components/drawer/NewVifDrawer.vue'
import { createNetwork } from '@/test/create-network.ts'
import { createVm } from '@/test/create-vm.ts'
import { t } from '@/test/i18n.ts'
import { xoCollectionsMock, mockXoCollections } from '@/test/mock-xo-collections.ts'
import { mountSettled } from '@/test/mount-with-props.ts'
import { itCancelsFromCancelButton, itConfirms, itDoesNotConfirm, itTellsRequiredFields } from '@core-test/drawer.ts'
import { dangerMessage } from '@core-test/field-messages.ts'
import { getInputWrapper } from '@core-test/find-input-labels.ts'
import { chooseSelectOption } from '@core-test/select.ts'

mockXoCollections('network', 'pif')

const VM = createVm()

const NETWORK = createNetwork({ $pool: VM.$pool })

beforeEach(() => {
  xoCollectionsMock.reset()
  xoCollectionsMock.networks.value = [NETWORK]
})

function mountDrawer() {
  return mountSettled(NewVifDrawer, { vmId: VM.id, poolId: VM.$pool })
}

async function mountDrawerOnNetwork() {
  const wrapper = await mountDrawer()
  await chooseSelectOption(wrapper, NETWORK.name_label, { container: getInputWrapper(wrapper, t('network')) })

  return wrapper
}

itTellsRequiredFields(mountDrawer)

describe('confirm', () => {
  itDoesNotConfirm('does not confirm a VIF without a network', mountDrawer, {
    [t('network')]: dangerMessage(t('network-required')),
  })

  itConfirms('confirms with the VIF to create on the VM of the page', mountDrawerOnNetwork, {
    vmId: VM.id,
    networkId: NETWORK.id,
    other_config: { 'ethtool-tx': 'true' },
  })
})

itCancelsFromCancelButton(mountDrawer)
