import { useXoKubernetesClusterCollection } from '@/modules/kubernetes/remote-resources/use-xo-kubernetes-cluster-collection.ts'
import KubernetesNodeTreeItem from '@/modules/treeview/components/KubernetesNodeTreeItem.vue'
import type { KubernetesNodeLeaf } from '@/modules/treeview/types/tree.type.ts'
import { createKubernetesNode } from '@/test/create-kubernetes-node.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsActionsMenu from '@core/components/menu/VtsActionsMenu.vue'
import UiLoader from '@core/components/ui/loader/UiLoader.vue'
import { objectIcon } from '@core/icons'
import { defineTree } from '@core/packages/tree/define-tree.ts'
import { useTree } from '@core/packages/tree/use-tree.ts'
import { mount } from '@vue/test-utils'

const useXoKubernetesClusterCollectionMock = mockedExport(useXoKubernetesClusterCollection)

const DELETING = t('operation-in-progress', { operation: t('deleting') })

// A worker: a control plane node shows a second icon
const workerNode = createKubernetesNode({ role: 'worker' })

beforeEach(() => {
  useXoKubernetesClusterCollectionMock.mockReturnValue({ getClusterById: () => undefined })
})

function mountNodeItem({ removed = false, node = workerNode } = {}) {
  const { nodes } = useTree(
    defineTree('nodes', [node], { getId: 'id', getLabel: 'name', discriminator: 'kubernetes-node' })
  )

  const wrapper = mount(KubernetesNodeTreeItem, {
    props: { leaf: nodes.value[0] as KubernetesNodeLeaf, removed },
    global: createGlobalTestConfig(),
  })

  return {
    icon: wrapper.getComponent(VtsIcon),
    hasLoader: wrapper.findComponent(UiLoader).exists(),
    isMenuDisabled: wrapper.getComponent(VtsActionsMenu).props('disabled'),
  }
}

describe('for a removed node', () => {
  it('shows the node as being deleted', () => {
    const { icon, hasLoader } = mountNodeItem({ removed: true })

    expect(icon.props()).toMatchObject({ name: objectIcon('kubernetes-node', 'busy'), tooltip: DELETING })
    expect(hasLoader).toBe(true)
  })

  it('shows the node as being deleted, whatever its last known state', () => {
    const node = { ...workerNode, is_draining: true }

    expect(mountNodeItem({ removed: true, node }).icon.props('tooltip')).toBe(DELETING)
  })

  it('disables its actions menu', () => {
    expect(mountNodeItem({ removed: true }).isMenuDisabled).toBe(true)
  })
})

describe('for a node still present', () => {
  it('shows the node as it is, with its actions menu enabled', () => {
    const { icon, hasLoader, isMenuDisabled } = mountNodeItem()

    expect(icon.props('name')).toBe('object:kubernetes-node')
    expect(hasLoader).toBe(false)
    expect(isMenuDisabled).toBe(false)
  })
})
