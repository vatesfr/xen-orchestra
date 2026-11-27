import NewNetworkDrawer from '@/modules/network/components/drawer/NewNetworkDrawer.vue'
import type { FrontXoPif } from '@/modules/pif/remote-resources/use-xo-pif-collection.ts'
import { createPif } from '@/test/create-pif.ts'
import { createPool } from '@/test/create-pool.ts'
import { t } from '@/test/i18n.ts'
import { xoCollectionsMock, mockXoCollections } from '@/test/mock-xo-collections.ts'
import { mountSettled } from '@/test/mount-with-props.ts'
import { itCancelsFromCancelButton, itConfirms, itDoesNotConfirm, itTellsRequiredFields } from '@core-test/drawer.ts'
import { fillField, getInputWrapper } from '@core-test/find-input-labels.ts'
import { chooseSelectOption } from '@core-test/select.ts'

mockXoCollections('pool', 'host', 'network', 'pif')

const POOL = createPool()

const PIF = createPif({ id: 'pif-1' as FrontXoPif['id'], device: 'eth0', $host: POOL.master })

beforeEach(() => {
  xoCollectionsMock.reset()
  xoCollectionsMock.pools.value = [POOL]
  xoCollectionsMock.pifs.value = [PIF]
})

function mountDrawer() {
  return mountSettled(NewNetworkDrawer, { poolId: POOL.id })
}

async function mountFilledDrawer() {
  const wrapper = await mountDrawer()
  await chooseSelectOption(wrapper, PIF.device, { container: getInputWrapper(wrapper, t('interface')) })
  await fillField(wrapper, t('name'), 'Network')
  await fillField(wrapper, t('vlan'), '10')

  return wrapper
}

itTellsRequiredFields(mountDrawer)

describe('confirm', () => {
  itDoesNotConfirm('does not confirm an incomplete network', mountDrawer)

  itConfirms('confirms with the network to create on the pool of the page', mountFilledDrawer, {
    poolId: POOL.id,
    name: 'Network',
    pif: PIF.id,
    vlan: 10,
  })
})

itCancelsFromCancelButton(mountDrawer)
