import V2vRememberedConnectionItem from '@/modules/v2v/components/source/V2vRememberedConnectionItem.vue'
import V2vRememberedConnectionList from '@/modules/v2v/components/source/V2vRememberedConnectionList.vue'
import type { V2vRememberedConnection } from '@/modules/v2v/types/v2v-remembered-connection.type.ts'
import { createV2vHypervRememberedConnection, createV2vRememberedConnection } from '@/test/create-v2v-connection.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { vmCollectionMock, mockXoVmCollection } from '@/test/mock-xo-vm-collection.ts'
import { V2V_PLATFORM } from '@vates/types'
import { mount } from '@vue/test-utils'

mockXoVmCollection()

beforeEach(() => {
  vmCollectionMock.reset()
})

function mountList(
  connections: V2vRememberedConnection[],
  disabled = false,
  connectablePlatforms = Object.values(V2V_PLATFORM)
) {
  return mount(V2vRememberedConnectionList, {
    props: { connections, connectablePlatforms, disabled },
    global: createGlobalTestConfig(),
  })
}

const CONNECTIONS = [createV2vRememberedConnection({ host: 'a.lab' }), createV2vRememberedConnection({ host: 'b.lab' })]

it('shows one item per connection, in order', () => {
  const items = mountList(CONNECTIONS).findAllComponents(V2vRememberedConnectionItem)

  expect(items.map(item => item.props('connection'))).toEqual(CONNECTIONS)
})

it('passes the disabled state to every item', () => {
  const items = mountList(CONNECTIONS, true).findAllComponents(V2vRememberedConnectionItem)

  expect(items.map(item => item.props('disabled'))).toEqual([true, true])
})

it('disables only the connections on a platform whose prerequisite is not met', () => {
  const connections = [createV2vHypervRememberedConnection(), CONNECTIONS[0]]

  const items = mountList(connections, false, [V2V_PLATFORM.VMWARE]).findAllComponents(V2vRememberedConnectionItem)

  expect(items.map(item => item.props('disabled'))).toEqual([true, false])
})

it('shows an empty state without connection', () => {
  const wrapper = mountList([])

  expect(wrapper.findAllComponents(V2vRememberedConnectionItem)).toHaveLength(0)
  expect(wrapper.text()).toContain(t('no-remembered-connection'))
})

it.each(['connect', 'edit', 'forget', 'forgetPassword'] as const)('forwards %s with the connection', async event => {
  const wrapper = mountList(CONNECTIONS)

  wrapper.findAllComponents(V2vRememberedConnectionItem)[1].vm.$emit(event, CONNECTIONS[1])

  expect(wrapper.emitted(event)).toEqual([[CONNECTIONS[1]]])
})
