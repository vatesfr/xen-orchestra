import ClusterSystemGeneralInformation from '@/modules/kubernetes/components/system/ClusterSystemGeneralInformation.vue'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { findCopiedValues } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mount } from '@vue/test-utils'

it('offers to copy the name and the UUID of the cluster', () => {
  const wrapper = mount(ClusterSystemGeneralInformation, {
    props: { cluster: createKubernetesCluster({ name: 'demo-cluster', id: 'cluster-42' }) },
    global: createGlobalTestConfig(),
  })

  expect(findCopiedValues(wrapper)).toEqual({ [t('name')]: 'demo-cluster', [t('uuid')]: 'cluster-42' })
})
