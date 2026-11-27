import NewTrafficRuleDrawer from '@/modules/traffic-rules/components/drawer/NewTrafficRuleDrawer.vue'
import { createNetwork } from '@/test/create-network.ts'
import { createPif } from '@/test/create-pif.ts'
import { createPool } from '@/test/create-pool.ts'
import { createVif } from '@/test/create-vif.ts'
import { t } from '@/test/i18n.ts'
import { xoCollectionsMock, mockXoCollections } from '@/test/mock-xo-collections.ts'
import { vmCollectionMock, mockXoVmCollection } from '@/test/mock-xo-vm-collection.ts'
import { vmDeviceCollectionsMock, mockXoVmDeviceCollections } from '@/test/mock-xo-vm-device-collections.ts'
import { mountSettled } from '@/test/mount-with-props.ts'
import { itCancelsFromCancelButton, itConfirms, itDoesNotConfirm, itTellsRequiredFields } from '@core-test/drawer.ts'
import { dangerMessage } from '@core-test/field-messages.ts'
import { fillField } from '@core-test/find-input-labels.ts'

mockXoCollections('pool', 'network', 'pif')

mockXoVmDeviceCollections('vif')

mockXoVmCollection()

const POOL = createPool()

const PIF = createPif()

const NETWORK = createNetwork({ $pool: POOL.id, PIFs: [PIF.id] })

// Opened from the traffic rules of a VIF, the drawer targets that VIF
const VIF = createVif({ $pool: POOL.id, $network: NETWORK.id })

beforeEach(() => {
  xoCollectionsMock.reset()
  vmCollectionMock.reset()
  vmDeviceCollectionsMock.reset()
  xoCollectionsMock.pools.value = [POOL]
  xoCollectionsMock.networks.value = [NETWORK]
  xoCollectionsMock.pifs.value = [PIF]
  vmDeviceCollectionsMock.vifs.value = [VIF]
})

function mountDrawer() {
  return mountSettled(NewTrafficRuleDrawer, { poolId: POOL.id, vifId: VIF.id })
}

async function mountFilledDrawer() {
  const wrapper = await mountDrawer()
  await fillField(wrapper, t('ip-address'), '10.0.0.1')
  await fillField(wrapper, t('port'), '80')

  return wrapper
}

itTellsRequiredFields(mountDrawer)

describe('confirm', () => {
  itDoesNotConfirm('does not confirm a rule without IP address nor port, and tells what is missing', mountDrawer, {
    [t('ip-address')]: expect.arrayContaining([dangerMessage(t('ip-address-required'))]),
    [t('port')]: [dangerMessage(t('port-required'))],
  })

  itConfirms('confirms with the traffic rule to create on the VIF', mountFilledDrawer, {
    targetType: 'VIF',
    targetId: VIF.id,
    allow: true,
    direction: 'from',
    protocol: 'TCP',
    ipRange: '10.0.0.1',
    port: 80,
  })
})

itCancelsFromCancelButton(mountDrawer)
