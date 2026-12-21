import { useWatchKubernetesCollection } from '@/modules/kubernetes/composables/use-watch-kubernetes-collection.composable.ts'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { BASE_URL } from '@/shared/utils/fetch.util.ts'
import { defineRemoteResource } from '@core/packages/remote-resource/define-remote-resource.ts'
import { useSorted } from '@vueuse/core'
import { reactify } from '@vueuse/shared'
import { ref, watch } from 'vue'

type ApiKubernetesCluster = Omit<XoKubernetesCluster, 'type'>

// CAPI always answers every field: this list only tells the privilege checks which fields a cluster can have
export const kubernetesClusterFields = [
  'api_server_port',
  'control_plane_endpoint',
  'control_plane_status',
  'created_at',
  'created_by_xo_user_id',
  'description',
  'id',
  'is_available',
  'is_control_plane_initialized',
  'is_cordon',
  'is_deleting',
  'is_draining',
  'is_infrastructure_provisioned',
  'is_reconciliation_paused',
  'is_scaling',
  'is_upgrading',
  'name',
  'phase',
  'pod_cidr_blocks',
  'service_cidr_blocks',
  'service_domain',
  'tags',
  'type',
  'worker_status',
] as const satisfies readonly (keyof XoKubernetesCluster)[]

function toXoCluster(cluster: ApiKubernetesCluster): XoKubernetesCluster {
  return {
    ...cluster,
    type: 'kubernetes-cluster',
    tags: cluster.tags ?? null,
  }
}

// Not `useXoCollectionState`: it only takes `@vates/types` records, and the Kubernetes ones live in web
export const useXoKubernetesClusterCollection = defineRemoteResource({
  url: `${BASE_URL}/kubernetes/clusters`,
  initWatchCollection: () => useWatchKubernetesCollection('kubernetes-cluster'),
  initialData: () => [] as ApiKubernetesCluster[],
  state: (rawClusters, context) => {
    const sortedRawClusters = useSorted(rawClusters, (cluster1, cluster2) => cluster1.name.localeCompare(cluster2.name))

    const clusters = ref<XoKubernetesCluster[]>([])

    watch(sortedRawClusters, _clusters => {
      clusters.value = _clusters.map(toXoCluster)
    })

    function getClusterById(id: XoKubernetesCluster['id'] | undefined) {
      if (id === undefined) {
        return undefined
      }

      return clusters.value.find(cluster => cluster.id === id)
    }

    return {
      clusters,
      getClusterById,
      useGetClusterById: reactify(getClusterById),
      areClustersReady: context.isReady,
      hasClusterFetchError: context.hasError,
    }
  },
})
