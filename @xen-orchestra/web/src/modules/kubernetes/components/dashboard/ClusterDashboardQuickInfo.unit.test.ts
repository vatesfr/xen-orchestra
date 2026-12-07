import ClusterDashboardQuickInfo from '@/modules/kubernetes/components/dashboard/ClusterDashboardQuickInfo.vue'
import { useXoKubernetesClusterCollection } from '@/modules/kubernetes/remote-resources/use-xo-kubernetes-cluster-collection.ts'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { findCopiedValues } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'

const useXoKubernetesClusterCollectionMock = mockedExport(useXoKubernetesClusterCollection)

beforeEach(() => {
  useXoKubernetesClusterCollectionMock.mockReturnValue({ areClustersReady: ref(true) })
})

it('offers to copy the UUID of the cluster', () => {
  const wrapper = mount(ClusterDashboardQuickInfo, {
    props: { cluster: createKubernetesCluster({ id: 'cluster-42' }) },
    global: createGlobalTestConfig(),
  })

  expect(findCopiedValues(wrapper)).toEqual({ [t('uuid')]: 'cluster-42' })
})
