<template>
  <div class="clusters-table">
    <UiTitle>
      {{ t('clusters') }}
      <template #action>
        <slot name="title-actions" />
      </template>
    </UiTitle>
    <VtsQueryBuilder v-bind="searchBindings" :schema />
    <div class="container">
      <VtsTable :state :pagination-bindings sticky="right">
        <thead>
          <HeadCells />
        </thead>
        <tbody>
          <VtsRow v-for="cluster of paginatedClusters" :key="cluster.id" :selected="selectedClusterId === cluster.id">
            <BodyCells :item="cluster" />
          </VtsRow>
        </tbody>
      </VtsTable>
    </div>
  </div>
</template>

<script setup lang="ts">
import ClusterActions from '@/modules/kubernetes/components/actions/ClusterActions.vue'
import { useXoKubernetesClusterOperationLabel } from '@/modules/kubernetes/composables/xo-kubernetes-cluster-operation-label.composable.ts'
import { useKubernetesClusterColumns } from '@/modules/kubernetes/tables/kubernetes-cluster-columns.ts'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import {
  clusterStatus,
  clusterVersion,
  formatNodesCount,
  getKubernetesClusterIcon,
} from '@/modules/kubernetes/utils/kubernetes-cluster.util.ts'
import { getKubernetesClusterRoute } from '@/modules/kubernetes/utils/kubernetes-routes.util.ts'
import { getKubernetesStatusSortValue } from '@/modules/kubernetes/utils/kubernetes-status-sort-value.util.ts'
import { kubernetesTagsToStrings } from '@/modules/kubernetes/utils/kubernetes-tags.util.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import { useQueryBuilderFilter } from '@core/packages/query-builder/use-query-builder-filter.ts'
import { useTableSort } from '@core/packages/table'
import { useBooleanSchema } from '@core/utils/query-builder/use-boolean-schema.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { useI18n } from 'vue-i18n'

const {
  clusters: rawClusters,
  busy,
  error,
} = defineProps<{
  clusters: XoKubernetesCluster[]
  busy?: boolean
  error?: boolean
}>()

defineSlots<{
  'title-actions'(): any
}>()

const { t } = useI18n()

const selectedClusterId = useRouteQuery('id')

const { getClusterIconTooltip } = useXoKubernetesClusterOperationLabel()

const { items: filteredClusters, searchBindings } = useQueryBuilderFilter('kubernetes-clusters', () => rawClusters)

const schema = useQueryBuilderSchema<XoKubernetesCluster>({
  '': useStringSchema(t('any-property')),
  name: useStringSchema(t('name')),
  is_available: useBooleanSchema(t('status'), {
    true: t('available'),
    false: t('not-available'),
  }),
  phase: useStringSchema(t('phase'), {
    Pending: t('pending'),
    Provisioning: t('provisioning'),
    Provisioned: t('provisioned'),
    Running: t('status:running'),
    Updating: t('updating'),
    Deleting: t('deleting'),
    Deleted: t('deleted'),
    Failed: t('failed'),
    Unknown: t('unknown'),
  }),
})

const state = useTableState({
  busy: () => busy,
  error: () => error,
  empty: () =>
    rawClusters.length === 0
      ? t('no-cluster-detected')
      : filteredClusters.value.length === 0
        ? { type: 'no-result' }
        : false,
})

const clusterSort = useTableSort({
  sortBy: {
    cluster: (cluster: XoKubernetesCluster) => cluster.name,
    status: (cluster: XoKubernetesCluster) => getKubernetesStatusSortValue(clusterStatus(cluster)),
    version: (cluster: XoKubernetesCluster) => clusterVersion(cluster),
    controlPlaneNodes: (cluster: XoKubernetesCluster) => formatNodesCount(cluster.control_plane_status),
    workerNodes: (cluster: XoKubernetesCluster) => formatNodesCount(cluster.worker_status),
    tags: (cluster: XoKubernetesCluster) => kubernetesTagsToStrings(cluster.tags)[0],
  },
  defaultSort: { columnId: 'cluster', direction: 'asc' },
  queryParam: 'kubernetes-clusters.sort',
})

const { pageRecords: paginatedClusters, paginationBindings } = usePagination('kubernetes-clusters', filteredClusters, {
  sort: clusterSort,
})

const { HeadCells, BodyCells } = useKubernetesClusterColumns({
  body: (cluster: XoKubernetesCluster) => {
    return {
      cluster: r =>
        r({
          label: cluster.name,
          to: getKubernetesClusterRoute(cluster.id),
          icon: getKubernetesClusterIcon(cluster),
          iconTooltip: getClusterIconTooltip(cluster),
        }),
      status: r => r(clusterStatus(cluster)),
      version: r => r(clusterVersion(cluster)),
      controlPlaneNodes: r => r(formatNodesCount(cluster.control_plane_status)),
      workerNodes: r => r(formatNodesCount(cluster.worker_status)),
      tags: r => r(kubernetesTagsToStrings(cluster.tags), 'info'),
      actions: r =>
        r({
          onClick: () => (selectedClusterId.value = cluster.id),
          component: ClusterActions,
          props: { cluster },
        }),
    }
  },
  sort: clusterSort,
})
</script>

<style scoped lang="postcss">
.container,
.clusters-table {
  display: flex;
  flex-direction: column;
}

.clusters-table {
  gap: 2.4rem;

  .container {
    gap: 0.8rem;
  }
}
</style>
