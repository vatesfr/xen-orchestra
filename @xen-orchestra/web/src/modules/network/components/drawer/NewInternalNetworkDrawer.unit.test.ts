import NewInternalNetworkDrawer from '@/modules/network/components/drawer/NewInternalNetworkDrawer.vue'
import { createPool } from '@/test/create-pool.ts'
import { cancelDrawer, getDrawerConfirmButton, submitDrawer } from '@/test/drawer.ts'
import { t } from '@/test/i18n.ts'
import { xoCollectionsMock, mockXoCollections } from '@/test/mock-xo-collections.ts'
import { mountWithProps } from '@/test/mount-with-props.ts'
import VtsRequiredHint from '@core/components/required-hint/VtsRequiredHint.vue'
import { setInputValue } from '@core-test/field-events.ts'
import { getInputWrapper } from '@core-test/find-input-labels.ts'
import { flushPromises } from '@vue/test-utils'

mockXoCollections('pool')

const POOL = createPool()

beforeEach(() => {
  xoCollectionsMock.reset()
  xoCollectionsMock.pools.value = [POOL]
})

async function mountDrawer() {
  const wrapper = mountWithProps(NewInternalNetworkDrawer, { poolId: POOL.id })
  await flushPromises()

  return wrapper
}

it('tells which fields are required', async () => {
  expect((await mountDrawer()).findComponent(VtsRequiredHint).exists()).toBe(true)
})

describe('confirm', () => {
  it('does not confirm an internal network without a name', async () => {
    const wrapper = await mountDrawer()

    await submitDrawer(wrapper)

    expect(wrapper.emitted('confirm')).toBeUndefined()
  })

  it('confirms with the internal network to create on the pool of the page', async () => {
    const wrapper = await mountDrawer()
    await setInputValue(wrapper, t('name'), 'Internal network')

    await submitDrawer(wrapper)

    expect(wrapper.emitted('confirm')).toEqual([[{ poolId: POOL.id, name: 'Internal network' }]])
  })
})

it('does not mention the management network for the MTU', async () => {
  const wrapper = await mountDrawer()

  expect(getInputWrapper(wrapper, t('mtu')).props('message')).toEqual([])
})

describe('confirm button', () => {
  it('does not warn about an MTU out of the range of physical interfaces', async () => {
    const wrapper = await mountDrawer()
    await setInputValue(wrapper, t('name'), 'Internal network')

    await setInputValue(wrapper, t('mtu'), '100')

    expect(getInputWrapper(wrapper, t('mtu')).props('message')).toEqual([])
    expect(getDrawerConfirmButton(wrapper).text()).toBe(t('action:create'))
    expect(getDrawerConfirmButton(wrapper).props('accent')).toBeUndefined()
  })
})

it('cancels from the cancel button', async () => {
  const wrapper = await mountDrawer()

  await cancelDrawer(wrapper)

  expect(wrapper.emitted('cancel')).toHaveLength(1)
})
