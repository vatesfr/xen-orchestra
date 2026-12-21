import NodeMainActions from '@/modules/kubernetes/components/actions/node/NodeMainActions.vue'
import { useXoKubernetesClusterCollection } from '@/modules/kubernetes/remote-resources/use-xo-kubernetes-cluster-collection.ts'
import { useXoKubernetesNodeCollection } from '@/modules/kubernetes/remote-resources/use-xo-kubernetes-node-collection.ts'
import { createKubernetesNode } from '@/test/create-kubernetes-node.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { openMoreActions } from '@/test/head-bar-actions.ts'
import { t } from '@/test/i18n.ts'
import { itCompactsMainActions } from '@/test/main-actions.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import { mount } from '@vue/test-utils'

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

it('restricts the node actions of a user who is not an admin', async () => {
  currentUserMock.logInUser()

  const wrapper = mount(NodeMainActions, { props: { node: createKubernetesNode() }, global: createGlobalTestConfig() })

  await openMoreActions(wrapper)

  const restrictedItems = wrapper.findAllComponents(MenuItem).filter(item => item.props('restricted'))

  expect(restrictedItems.map(item => item.text())).toEqual([
    expect.stringContaining(t('action:cordon')),
    expect.stringContaining(t('action:drain')),
  ])
})
