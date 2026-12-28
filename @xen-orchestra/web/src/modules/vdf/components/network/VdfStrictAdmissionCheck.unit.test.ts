import VdfNetworkFirewallCard from '@/modules/vdf/components/network/VdfNetworkFirewallCard.vue'
import type { useVdfFirewallRights } from '@/modules/vdf/composables/vdf-rights.composable.ts'
import type { useVdfPublishedPolicy } from '@/modules/vdf/remote-resources/use-vdf-published-policy.ts'
import type { FrontXoVif, useXoVifCollection } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import { createNetwork } from '@/test/create-network.ts'
import { createPool } from '@/test/create-pool.ts'
import { createVif } from '@/test/create-vif.ts'
import { createVm } from '@/test/create-vm.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import { mount } from '@vue/test-utils'
import { nextTick, ref } from 'vue'

mockXoCollections('pool', 'network', 'host')
mockXoVmCollection()
const vifs = ref<FrontXoVif[]>([])
const areVifsFetching = ref(false)
const hasVifFetchError = ref(false)
const rights = ref<{ read: boolean }>()
const isUnavailable = ref(false)

mockModule(import('@/modules/vif/remote-resources/use-xo-vif-collection.ts'), () => ({
  useXoVifCollection: (() => ({
    vifs,
    areVifsReady: ref(true),
    areVifsFetching,
    hasVifFetchError,
  })) as unknown as typeof useXoVifCollection,
}))
mockModule(import('@/modules/vdf/composables/vdf-rights.composable.ts'), () => ({
  useVdfFirewallRights: (() => ({
    rights,
    isUnavailable,
    can: () => rights.value?.read !== false,
    lockReason: () => 'read only',
  })) as unknown as typeof useVdfFirewallRights,
}))
mockModule(import('@/modules/vdf/remote-resources/use-vdf-published-policy.ts'), () => ({
  useVdfPublishedPolicy: (() => ({ publishedPolicy: ref() })) as unknown as typeof useVdfPublishedPolicy,
}))

beforeEach(() => {
  xoCollectionsMock.reset()
  xoCollectionsMock.pools.value = [createPool({ otherConfig: { 'vdf:policy': '{}' } })]
  vmCollectionMock.reset()
  rights.value = { read: true }
  isUnavailable.value = false
  vifs.value = []
  areVifsFetching.value = false
  hasVifFetchError.value = false
})

function panel() {
  return mount(VdfNetworkFirewallCard, {
    props: { network: createNetwork() },
    global: createGlobalTestConfig(),
  })
}

async function openCheck() {
  const section = panel().get('details')
  section.element.open = true
  await section.trigger('toggle')
  return section
}

it('only offers the check with a current firewall read grant', async () => {
  rights.value = undefined
  const wrapper = panel()
  expect(wrapper.find('details').exists()).toBe(false)
  rights.value = { read: true }
  await nextTick()
  expect(wrapper.get('summary').text()).toBe(t('firewall:network:strict:check'))
  isUnavailable.value = true
  await nextTick()
  expect(wrapper.find('details').exists()).toBe(false)
  isUnavailable.value = false
  rights.value = { read: false }
  await nextTick()
  expect(wrapper.find('details').exists()).toBe(false)
})

it('only describes visible VIFs, including detached ones without a visible VM, with no activation control', async () => {
  vmCollectionMock.vms.value = [createVm({ name_label: 'visible VM' })]
  vifs.value = [
    createVif({ lockingMode: 'locked' }),
    createVif({
      id: 'hidden-vm-vif' as FrontXoVif['id'],
      $VM: 'hidden' as FrontXoVif['$VM'],
      MAC: '02:00:00:00:00:01',
      attached: false,
      lockingMode: undefined,
    }),
  ]
  const section = await openCheck()
  expect(section.text()).toContain(t('firewall:network:strict:scope'))
  expect(section.text()).toContain(t('firewall:network:strict:blocked', { n: 2 }, 2))
  expect(section.text()).toContain('visible VM')
  expect(section.text()).toContain(t('firewall:network:strict:locked'))
  expect(section.text()).toContain('02:00:00:00:00:01')
  expect(section.text()).toContain(t('firewall:network:strict:unknown'))
  expect(section.find('button,input').exists()).toBe(false)

  vifs.value = [createVif()]
  await nextTick()
  expect(section.text()).toContain(t('firewall:network:strict:blocked', { n: 0 }, 0))
  expect(section.text()).toContain(t('firewall:network:strict:scope'))
  expect(section.find('li').exists()).toBe(false)
})

it('does not present an empty, loading or failed collection as compatible', async () => {
  const section = await openCheck()
  expect(section.text()).toContain(t('firewall:network:strict:empty'))
  areVifsFetching.value = true
  vifs.value = [createVif()]
  await nextTick()
  expect(section.text()).toContain(t('loading'))
  expect(section.text()).not.toContain(t('firewall:network:strict:blocked', { n: 0 }, 0))
  hasVifFetchError.value = true
  await nextTick()
  expect(section.text()).toContain(t('firewall:network:strict:error'))
})
