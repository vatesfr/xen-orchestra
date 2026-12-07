import ClusterSystemNetworking from '@/modules/kubernetes/components/system/ClusterSystemNetworking.vue'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { findCopiedValues } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mount } from '@vue/test-utils'

it('offers to copy the control plane endpoint of the cluster', () => {
  const wrapper = mount(ClusterSystemNetworking, {
    props: { cluster: createKubernetesCluster({ control_plane_endpoint: '10.0.0.42' }) },
    global: createGlobalTestConfig(),
  })

  expect(findCopiedValues(wrapper)).toEqual({ [t('control-plane-endpoint')]: '10.0.0.42' })
})
