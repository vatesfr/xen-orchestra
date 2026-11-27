import NewBondedNetworkDrawer from '@/modules/network/components/drawer/NewBondedNetworkDrawer.vue'
import type { FrontXoPif } from '@/modules/pif/remote-resources/use-xo-pif-collection.ts'
import { createPif } from '@/test/create-pif.ts'
import { createPool } from '@/test/create-pool.ts'
import { t } from '@/test/i18n.ts'
import { xoCollectionsMock, mockXoCollections } from '@/test/mock-xo-collections.ts'
import { mountSettled } from '@/test/mount-with-props.ts'
import { itCancelsFromCancelButton, itConfirms, itDoesNotConfirm, itTellsRequiredFields } from '@core-test/drawer.ts'
import { fillField, getInputWrapper } from '@core-test/find-input-labels.ts'
import { chooseSelectOption, pickSelectOption } from '@core-test/select.ts'
import { BOND_MODE } from '@vates/types'

mockXoCollections('pool', 'host', 'network', 'pif')

const POOL = createPool()

const PIFS = [
  createPif({ id: 'pif-1' as FrontXoPif['id'], device: 'eth0', $host: POOL.master }),
  createPif({ id: 'pif-2' as FrontXoPif['id'], device: 'eth1', $host: POOL.master }),
]

beforeEach(() => {
  xoCollectionsMock.reset()
  xoCollectionsMock.pools.value = [POOL]
  xoCollectionsMock.pifs.value = PIFS
})

function mountDrawer() {
  return mountSettled(NewBondedNetworkDrawer, { poolId: POOL.id })
}

async function mountFilledDrawer() {
  const wrapper = await mountDrawer()
  await chooseSelectOption(wrapper, 'eth0', { container: getInputWrapper(wrapper, t('interfaces')) })
  await pickSelectOption(wrapper, 'eth1')
  await chooseSelectOption(wrapper, BOND_MODE.ACTIVE_BACKUP, { container: getInputWrapper(wrapper, t('bond-mode')) })
  await fillField(wrapper, t('name'), 'Bonded network')

  return wrapper
}

itTellsRequiredFields(mountDrawer)

describe('confirm', () => {
  itDoesNotConfirm('does not confirm an incomplete bonded network', mountDrawer)

  itConfirms('confirms with the bonded network to create on the pool of the page', mountFilledDrawer, {
    poolId: POOL.id,
    name: 'Bonded network',
    pifIds: ['pif-1', 'pif-2'],
    bondMode: BOND_MODE.ACTIVE_BACKUP,
  })
})

itCancelsFromCancelButton(mountDrawer)
