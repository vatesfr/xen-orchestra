import NodeMainActions from '@/modules/kubernetes/components/actions/node/NodeMainActions.vue'
import { useXoKubernetesNodeCollection } from '@/modules/kubernetes/remote-resources/use-xo-kubernetes-node-collection.ts'
import { createKubernetesNode } from '@/test/create-kubernetes-node.ts'
import { t } from '@/test/i18n.ts'
import { itCompactsMainActions } from '@/test/main-actions.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const useXoKubernetesNodeCollectionMock = mockedExport(useXoKubernetesNodeCollection)

beforeEach(() => {
  useXoKubernetesNodeCollectionMock.mockReturnValue({ $context: { forceReload: vi.fn() } })
})

itCompactsMainActions(NodeMainActions, {
  props: () => ({ node: createKubernetesNode() }),
  otherMenuItem: t('action:cordon'),
})
