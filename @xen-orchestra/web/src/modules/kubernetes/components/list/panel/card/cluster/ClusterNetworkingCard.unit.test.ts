import ClusterNetworkingCard from '@/modules/kubernetes/components/list/panel/card/cluster/ClusterNetworkingCard.vue'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { findPanelCardTitleLabel } from '@/test/find-card-title.ts'
import { findCardCopiedValues, findCardLabelledValueLists } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import VtsCopyAllMenuItem from '@core/components/copy-all-menu-item/VtsCopyAllMenuItem.vue'
import { mount } from '@vue/test-utils'

function mountNetworkingCard(cluster: XoKubernetesCluster = createKubernetesCluster()) {
  return mount(ClusterNetworkingCard, {
    props: { cluster },
    global: createGlobalTestConfig(),
  })
}

const clusterWithCidrBlocks = createKubernetesCluster({
  pod_cidr_blocks: ['192.168.0.0/16', '10.244.0.0/16'],
  service_cidr_blocks: ['10.96.0.0/12'],
})

it('renders the card title', () => {
  const wrapper = mountNetworkingCard()

  expect(findPanelCardTitleLabel(wrapper)).toBe(t('networking'))
})

it('lists each kind of CIDR block under a single label', () => {
  const wrapper = mountNetworkingCard(clusterWithCidrBlocks)

  expect(findCardLabelledValueLists(wrapper)).toEqual({
    [t('control-plane-endpoint')]: ['10.0.0.1'],
    [t('api-server-port')]: ['6443'],
    [t('pod-cidr-blocks')]: ['192.168.0.0/16', '10.244.0.0/16'],
    [t('service-cidr-blocks')]: ['10.96.0.0/12'],
    [t('service-domain')]: ['cluster.local'],
  })
})

it('offers to copy each value, and all the CIDR blocks of a kind when there are several', () => {
  const wrapper = mountNetworkingCard(clusterWithCidrBlocks)

  expect(findCardCopiedValues(wrapper)).toEqual([
    '10.0.0.1',
    '6443',
    '192.168.0.0/16',
    '10.244.0.0/16',
    '10.96.0.0/12',
    'cluster.local',
  ])
  expect(wrapper.findAllComponents(VtsCopyAllMenuItem).map(copyAll => copyAll.props('values'))).toEqual([
    ['192.168.0.0/16', '10.244.0.0/16'],
  ])
})

it('shows empty CIDR block rows when the cluster has none', () => {
  const wrapper = mountNetworkingCard(createKubernetesCluster({ pod_cidr_blocks: null, service_cidr_blocks: null }))

  expect(findCardLabelledValueLists(wrapper)).toMatchObject({
    [t('pod-cidr-blocks')]: [''],
    [t('service-cidr-blocks')]: [''],
  })
  expect(findCardCopiedValues(wrapper)).toEqual(['10.0.0.1', '6443', 'cluster.local'])
})
