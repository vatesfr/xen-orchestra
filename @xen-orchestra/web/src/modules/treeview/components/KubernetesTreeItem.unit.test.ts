import { useXoKubernetesClusterCollection } from '@/modules/kubernetes/remote-resources/use-xo-kubernetes-cluster-collection.ts'
import { KUBERNETES_ROOT_ID, type XoKubernetesRoot } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import KubernetesTreeItem from '@/modules/treeview/components/KubernetesTreeItem.vue'
import type { KubernetesBranch } from '@/modules/treeview/types/tree.type.ts'
import { createTestRouter } from '@/test/create-test-router.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { defineTree } from '@core/packages/tree/define-tree.ts'
import { useTree } from '@core/packages/tree/use-tree.ts'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'

const useXoKubernetesClusterCollectionMock = mockedExport(useXoKubernetesClusterCollection)

const kubernetesRoot: XoKubernetesRoot = { id: KUBERNETES_ROOT_ID, type: 'kubernetes', name: 'Kubernetes' }

beforeEach(() => {
  useXoKubernetesClusterCollectionMock.mockReturnValue({ clusters: ref([]) })
})

async function isKubernetesRowHighlightedOn(path: string) {
  const router = createTestRouter()

  await router.push(path)

  const { nodes } = useTree(
    defineTree('kubernetes', [kubernetesRoot], { getLabel: 'name', discriminator: 'kubernetes' }, (): never[] => [])
  )

  const wrapper = mount(KubernetesTreeItem, {
    props: { branch: nodes.value[0] as KubernetesBranch },
    global: createGlobalTestConfig({ router }),
  })

  const classes = wrapper.get('.ui-tree-item-label').classes()

  return classes.includes('active') || classes.includes('exact-active')
}

it.each(['/kubernetes/clusters', '/kubernetes/nodes'])('highlights the Kubernetes row on %s', async path => {
  expect(await isKubernetesRowHighlightedOn(path)).toBe(true)
})

it('does not highlight the Kubernetes row on the page of a cluster', async () => {
  expect(await isKubernetesRowHighlightedOn('/kubernetes/cluster/cluster-1')).toBe(false)
})
