import NewInternalNetworkDrawer from '@/modules/network/components/drawer/NewInternalNetworkDrawer.vue'
import { createPool } from '@/test/create-pool.ts'
import { t } from '@/test/i18n.ts'
import { xoCollectionsMock, mockXoCollections } from '@/test/mock-xo-collections.ts'
import { mountSettled } from '@/test/mount-with-props.ts'
import { itCancelsFromCancelButton, itConfirms, itDoesNotConfirm, itTellsRequiredFields } from '@core-test/drawer.ts'
import { fillField } from '@core-test/find-input-labels.ts'

mockXoCollections('pool')

const POOL = createPool()

beforeEach(() => {
  xoCollectionsMock.reset()
  xoCollectionsMock.pools.value = [POOL]
})

function mountDrawer() {
  return mountSettled(NewInternalNetworkDrawer, { poolId: POOL.id })
}

async function mountNamedDrawer() {
  const wrapper = await mountDrawer()
  await fillField(wrapper, t('name'), 'Internal network')

  return wrapper
}

itTellsRequiredFields(mountDrawer)

describe('confirm', () => {
  itDoesNotConfirm('does not confirm an internal network without a name', mountDrawer)

  itConfirms('confirms with the internal network to create on the pool of the page', mountNamedDrawer, {
    poolId: POOL.id,
    name: 'Internal network',
  })
})

itCancelsFromCancelButton(mountDrawer)
