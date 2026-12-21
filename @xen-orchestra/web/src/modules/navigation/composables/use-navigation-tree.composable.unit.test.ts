import { useXoKubernetesClusterCollection } from '@/modules/kubernetes/remote-resources/use-xo-kubernetes-cluster-collection.ts'
import { useXoKubernetesNodeCollection } from '@/modules/kubernetes/remote-resources/use-xo-kubernetes-node-collection.ts'
import type { XoKubernetesCluster, XoKubernetesNode } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { useNavigationTree } from '@/modules/navigation/composables/use-navigation-tree.composable.ts'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { createKubernetesNode } from '@/test/create-kubernetes-node.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoServerCollection, serverCollectionMock } from '@/test/mock-xo-server-collection.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { ref } from 'vue'

mockXoCollections('pool', 'host')

mockXoVmCollection()

mockXoServerCollection()

const kubernetesClusterCollectionMock = mockedExport(useXoKubernetesClusterCollection)

const kubernetesNodeCollectionMock = mockedExport(useXoKubernetesNodeCollection)

const CLUSTER = createKubernetesCluster({ id: 'cluster-1', name: 'alpha' })

const OTHER_CLUSTER = createKubernetesCluster({ id: 'cluster-2', name: 'beta' })

const NODE = createKubernetesNode({ id: 'node-1', $cluster: CLUSTER.id })

const clusters = ref<XoKubernetesCluster[]>([])

const nodesByCluster = ref(new Map<XoKubernetesCluster['id'], XoKubernetesNode[]>())

beforeEach(() => {
  xoCollectionsMock.reset()
  serverCollectionMock.reset()
  vmCollectionMock.reset()
  clusters.value = [CLUSTER, OTHER_CLUSTER]
  nodesByCluster.value = new Map([[CLUSTER.id, [NODE]]])
  kubernetesClusterCollectionMock.mockReturnValue({ clusters, areClustersReady: ref(true) })
  kubernetesNodeCollectionMock.mockReturnValue({ nodesByCluster, areNodesReady: ref(true) })
})

function mountNavigationTree() {
  const frozen = ref(false)

  const { wrapper } = mountComposable(() => useNavigationTree({ frozen }))

  const findTreeItem = (dataId: string) => wrapper.vm.treeItems.find(treeItem => treeItem.node.dataId === dataId)

  return { frozen, findTreeItem }
}

describe('while the tree is frozen', () => {
  it('keeps a removed Kubernetes cluster and its nodes in place, marked as removed', () => {
    const { frozen, findTreeItem } = mountNavigationTree()

    expect(findTreeItem(CLUSTER.id)?.isRemoved).toBe(false)

    frozen.value = true
    clusters.value = [OTHER_CLUSTER]

    expect(findTreeItem(CLUSTER.id)?.isRemoved).toBe(true)
    expect(findTreeItem(NODE.id)?.isRemoved).toBe(true)
    expect(findTreeItem(OTHER_CLUSTER.id)?.isRemoved).toBe(false)
  })

  it('keeps a removed Kubernetes node in place, marked as removed', () => {
    const { frozen, findTreeItem } = mountNavigationTree()

    expect(findTreeItem(NODE.id)?.isRemoved).toBe(false)

    frozen.value = true
    nodesByCluster.value = new Map([[CLUSTER.id, []]])

    expect(findTreeItem(NODE.id)?.isRemoved).toBe(true)
    expect(findTreeItem(CLUSTER.id)?.isRemoved).toBe(false)
  })
})

it('drops a removed Kubernetes cluster and its nodes once the tree is unfrozen', () => {
  const { frozen, findTreeItem } = mountNavigationTree()

  expect(findTreeItem(CLUSTER.id)?.isRemoved).toBe(false)

  frozen.value = true
  clusters.value = [OTHER_CLUSTER]
  frozen.value = false

  expect(findTreeItem(CLUSTER.id)).toBeUndefined()
  expect(findTreeItem(NODE.id)).toBeUndefined()
})
