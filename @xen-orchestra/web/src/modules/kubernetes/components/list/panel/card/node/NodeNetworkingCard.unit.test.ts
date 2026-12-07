import NodeNetworkingCard from '@/modules/kubernetes/components/list/panel/card/node/NodeNetworkingCard.vue'
import type { XoKubernetesNode } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { createKubernetesNode } from '@/test/create-kubernetes-node.ts'
import { findPanelCardTitleLabel } from '@/test/find-card-title.ts'
import { findCardCopiedValues, findCardLabelledValueLists } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import VtsCopyAllMenuItem from '@core/components/copy-all-menu-item/VtsCopyAllMenuItem.vue'
import { mount } from '@vue/test-utils'

function mountNetworkingCard(node: XoKubernetesNode = createKubernetesNode()) {
  return mount(NodeNetworkingCard, {
    props: { node },
    global: createGlobalTestConfig(),
  })
}

it('renders the card title', () => {
  const wrapper = mountNetworkingCard()

  expect(findPanelCardTitleLabel(wrapper)).toBe(t('networking'))
})

it('lists the IP addresses of the node under a single label', () => {
  const wrapper = mountNetworkingCard(createKubernetesNode({ ips: ['10.0.0.2', '10.0.0.3'] }))

  expect(findCardLabelledValueLists(wrapper)).toEqual({ [t('ip-addresses')]: ['10.0.0.2', '10.0.0.3'] })
})

it('offers to copy each IP address and all of them', () => {
  const wrapper = mountNetworkingCard(createKubernetesNode({ ips: ['10.0.0.2', '10.0.0.3'] }))

  expect(findCardCopiedValues(wrapper)).toEqual(['10.0.0.2', '10.0.0.3'])
  expect(wrapper.getComponent(VtsCopyAllMenuItem).props('values')).toEqual(['10.0.0.2', '10.0.0.3'])
})

it('offers no copy of all the IP addresses for a single one', () => {
  const wrapper = mountNetworkingCard(createKubernetesNode({ ips: ['10.0.0.2'] }))

  expect(findCardCopiedValues(wrapper)).toEqual(['10.0.0.2'])
  expect(wrapper.findComponent(VtsCopyAllMenuItem).exists()).toBe(false)
})

it('shows an empty address row when the node has no IP address', () => {
  const wrapper = mountNetworkingCard(createKubernetesNode({ ips: null }))

  expect(findCardLabelledValueLists(wrapper)).toEqual({ [t('ip-addresses')]: [''] })
  expect(findCardCopiedValues(wrapper)).toEqual([])
})
