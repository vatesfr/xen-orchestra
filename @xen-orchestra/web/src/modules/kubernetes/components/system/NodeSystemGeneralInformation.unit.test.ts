import NodeSystemGeneralInformation from '@/modules/kubernetes/components/system/NodeSystemGeneralInformation.vue'
import { useXoKubernetesClusterCollection } from '@/modules/kubernetes/remote-resources/use-xo-kubernetes-cluster-collection.ts'
import { createKubernetesNode } from '@/test/create-kubernetes-node.ts'
import { findCopiedValues } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { mount } from '@vue/test-utils'

mockXoVmCollection()

const useXoKubernetesClusterCollectionMock = mockedExport(useXoKubernetesClusterCollection)

beforeEach(() => {
  vmCollectionMock.reset()
  useXoKubernetesClusterCollectionMock.mockReturnValue({ getClusterById: () => undefined })
})

it('offers to copy the name and the UUID of the node', () => {
  const wrapper = mount(NodeSystemGeneralInformation, {
    props: { node: createKubernetesNode({ name: 'demo-cluster-worker-abcde', id: 'node-42' }) },
    global: createGlobalTestConfig(),
  })

  expect(findCopiedValues(wrapper)).toEqual({ [t('name')]: 'demo-cluster-worker-abcde', [t('uuid')]: 'node-42' })
})
