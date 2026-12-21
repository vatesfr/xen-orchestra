import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import KubernetesClusterTreeItem from '@/modules/treeview/components/KubernetesClusterTreeItem.vue'
import type { KubernetesClusterBranch } from '@/modules/treeview/types/tree.type.ts'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsActionsMenu from '@core/components/menu/VtsActionsMenu.vue'
import UiLoader from '@core/components/ui/loader/UiLoader.vue'
import { objectIcon } from '@core/icons'
import { defineTree } from '@core/packages/tree/define-tree.ts'
import { useTree } from '@core/packages/tree/use-tree.ts'
import { mount } from '@vue/test-utils'

const DELETING = t('operation-in-progress', { operation: t('deleting') })

const settledNodesStatus: XoKubernetesCluster['control_plane_status'] = {
  available_replicas: 1,
  desired_replicas: 1,
  ready_replicas: 1,
  up_to_date_replicas: 1,
  replicas: 1,
  versions: [],
}

const settledCluster = createKubernetesCluster({
  control_plane_status: settledNodesStatus,
  worker_status: settledNodesStatus,
})

function mountClusterItem({ removed = false, cluster = settledCluster } = {}) {
  const { nodes } = useTree(
    defineTree(
      'clusters',
      [cluster],
      { getId: 'id', getLabel: 'name', discriminator: 'kubernetes-cluster' },
      (): never[] => []
    )
  )

  const wrapper = mount(KubernetesClusterTreeItem, {
    props: { branch: nodes.value[0] as KubernetesClusterBranch, removed },
    global: createGlobalTestConfig(),
  })

  return {
    icon: wrapper.getComponent(VtsIcon),
    hasLoader: wrapper.findComponent(UiLoader).exists(),
    isMenuDisabled: wrapper.getComponent(VtsActionsMenu).props('disabled'),
  }
}

describe('for a removed cluster', () => {
  it('shows the cluster as being deleted', () => {
    const { icon, hasLoader } = mountClusterItem({ removed: true })

    expect(icon.props()).toMatchObject({ name: objectIcon('kubernetes-cluster', 'busy'), tooltip: DELETING })
    expect(hasLoader).toBe(true)
  })

  it('shows the cluster as being deleted, whatever its last known operation', () => {
    const cluster = { ...settledCluster, is_upgrading: true }

    expect(mountClusterItem({ removed: true, cluster }).icon.props('tooltip')).toBe(DELETING)
  })

  it('disables its actions menu', () => {
    expect(mountClusterItem({ removed: true }).isMenuDisabled).toBe(true)
  })
})

describe('for a cluster still present', () => {
  it('shows the cluster as it is, with its actions menu enabled', () => {
    const { icon, hasLoader, isMenuDisabled } = mountClusterItem()

    expect(icon.props('name')).toBe('object:kubernetes-cluster')
    expect(hasLoader).toBe(false)
    expect(isMenuDisabled).toBe(false)
  })
})
