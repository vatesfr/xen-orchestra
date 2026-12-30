import EditVifDrawer from '@/modules/vif/components/drawer/EditVifDrawer.vue'
import { createNetwork } from '@/test/create-network.ts'
import { createVif } from '@/test/create-vif.ts'
import { cancelDrawer, submitDrawer } from '@/test/drawer.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mountWithProps } from '@/test/mount-with-props.ts'
import VtsRequiredHint from '@core/components/required-hint/VtsRequiredHint.vue'
import { flushPromises } from '@vue/test-utils'

mockXoCollections('network', 'pif')

const NETWORK = createNetwork()

const VIF = createVif({ $network: NETWORK.id, MAC: '00:16:3e:11:22:33' })

beforeEach(() => {
  xoCollectionsMock.reset()
  xoCollectionsMock.networks.value = [NETWORK]
})

async function mountDrawer() {
  const wrapper = mountWithProps(EditVifDrawer, { vif: VIF })
  await flushPromises()

  return wrapper
}

it('tells which fields are required', async () => {
  expect((await mountDrawer()).findComponent(VtsRequiredHint).exists()).toBe(true)
})

it('selects the network of the VIF once the networks are loaded', async () => {
  xoCollectionsMock.networks.value = []
  xoCollectionsMock.areNetworksReady.value = false
  const wrapper = await mountDrawer()

  xoCollectionsMock.networks.value = [NETWORK]
  xoCollectionsMock.areNetworksReady.value = true
  await flushPromises()

  expect(wrapper.text()).toContain(NETWORK.name_label)
})

it('confirms with the values of the VIF', async () => {
  const wrapper = await mountDrawer()

  await submitDrawer(wrapper)

  expect(wrapper.emitted('confirm')).toEqual([
    [{ networkId: NETWORK.id, MAC: VIF.MAC, other_config: { 'ethtool-tx': 'true' } }],
  ])
})

it('cancels from the cancel button', async () => {
  const wrapper = await mountDrawer()

  await cancelDrawer(wrapper)

  expect(wrapper.emitted('cancel')).toHaveLength(1)
})
