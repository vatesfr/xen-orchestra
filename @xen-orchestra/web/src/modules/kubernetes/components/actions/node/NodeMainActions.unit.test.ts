import NodeMainActions from '@/modules/kubernetes/components/actions/node/NodeMainActions.vue'
import { useXoKubernetesClusterCollection } from '@/modules/kubernetes/remote-resources/use-xo-kubernetes-cluster-collection.ts'
import { useXoKubernetesNodeCollection } from '@/modules/kubernetes/remote-resources/use-xo-kubernetes-node-collection.ts'
import { createKubernetesNode } from '@/test/create-kubernetes-node.ts'
import { t } from '@/test/i18n.ts'
import { itCompactsMainActions } from '@/test/main-actions.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const useXoKubernetesNodeCollectionMock = mockedExport(useXoKubernetesNodeCollection)

const useXoKubernetesClusterCollectionMock = mockedExport(useXoKubernetesClusterCollection)

beforeEach(() => {
  useXoKubernetesNodeCollectionMock.mockReturnValue({ $context: { forceReload: vi.fn() } })
  useXoKubernetesClusterCollectionMock.mockReturnValue({ getClusterById: () => undefined })
})

itCompactsMainActions(NodeMainActions, {
  props: () => ({ node: createKubernetesNode() }),
  otherMenuItem: t('action:cordon'),
})
