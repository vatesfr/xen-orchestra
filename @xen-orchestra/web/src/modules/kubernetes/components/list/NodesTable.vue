<template>
  <div class="nodes-table">
    <UiTitle>
      {{ t('nodes') }}
    </UiTitle>
    <VtsQueryBuilder v-bind="searchBindings" :schema />
    <div class="container">
      <VtsTable :state :pagination-bindings sticky="right">
        <thead>
          <HeadCells />
        </thead>
        <tbody>
          <VtsRow v-for="node of paginatedNodes" :key="node.id" :selected="selectedNodeId === node.id">
            <BodyCells :item="node" />
          </VtsRow>
        </tbody>
      </VtsTable>
    </div>
  </div>
</template>

<script setup lang="ts">
import NodeActions from '@/modules/kubernetes/components/actions/node/NodeActions.vue'
import { useXoKubernetesNodeOperationLabel } from '@/modules/kubernetes/composables/xo-kubernetes-node-operation-label.composable.ts'
import { useXoKubernetesNodeUtils } from '@/modules/kubernetes/composables/xo-kubernetes-node-utils.composable.ts'
import { useXoKubernetesClusterCollection } from '@/modules/kubernetes/remote-resources/use-xo-kubernetes-cluster-collection.ts'
import { useKubernetesNodeColumns } from '@/modules/kubernetes/tables/kubernetes-node-columns.ts'
import type { XoKubernetesNode } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import {
  getKubernetesNodeIcon,
  isControlPlaneNode,
  nodeReadyStatus,
} from '@/modules/kubernetes/utils/kubernetes-node.util.ts'
import { getKubernetesNodeRoute } from '@/modules/kubernetes/utils/kubernetes-routes.util.ts'
import { getKubernetesStatusSortValue } from '@/modules/kubernetes/utils/kubernetes-status-sort-value.util.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { icon } from '@core/icons'
import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import { useQueryBuilderFilter } from '@core/packages/query-builder/use-query-builder-filter.ts'
import { useTableSort } from '@core/packages/table'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { useI18n } from 'vue-i18n'

const {
  nodes: rawNodes,
  busy,
  error,
} = defineProps<{
  nodes: XoKubernetesNode[]
  busy?: boolean
  error?: boolean
}>()

const { t } = useI18n()

const selectedNodeId = useRouteQuery('id')

const { items: filteredNodes, searchBindings } = useQueryBuilderFilter('kubernetes-nodes', () => rawNodes)

const { roleLabels } = useXoKubernetesNodeUtils()

const { getClusterById } = useXoKubernetesClusterCollection()

const { getNodeIconTooltip } = useXoKubernetesNodeOperationLabel()

const schema = useQueryBuilderSchema<XoKubernetesNode>({
  '': useStringSchema(t('any-property')),
  name: useStringSchema(t('name')),
  role: useStringSchema(t('role'), {
    'control-plane': t('control-plane'),
    worker: t('worker'),
  }),
  status: useStringSchema(t('status'), {
    Ready: t('kubernetes-node:status:ready'),
    NotReady: t('kubernetes-node:status:not-ready'),
    Unknown: t('unknown'),
  }),
})

const state = useTableState({
  busy: () => busy,
  error: () => error,
  empty: () =>
    rawNodes.length === 0 ? t('no-node-detected') : filteredNodes.value.length === 0 ? { type: 'no-result' } : false,
})

const nodeSort = useTableSort({
  sortBy: {
    name: (node: XoKubernetesNode) => node.name,
    status: (node: XoKubernetesNode) => getKubernetesStatusSortValue(nodeReadyStatus(node)),
    role: (node: XoKubernetesNode) => roleLabels.value[node.role],
    version: (node: XoKubernetesNode) => node.version,
    ipAddresses: (node: XoKubernetesNode) => node.ips?.[0],
  },
  defaultSort: { columnId: 'name', direction: 'asc' },
  queryParam: 'kubernetes-nodes.sort',
})

const { pageRecords: paginatedNodes, paginationBindings } = usePagination('kubernetes-nodes', filteredNodes, {
  sort: nodeSort,
})

const { HeadCells, BodyCells } = useKubernetesNodeColumns({
  body: (node: XoKubernetesNode) => {
    const cluster = getClusterById(node.$cluster)

    return {
      name: r =>
        r({
          label: node.name,
          to: getKubernetesNodeRoute(node.id),
          icon: getKubernetesNodeIcon(node, cluster),
          iconTooltip: getNodeIconTooltip(node, cluster),
          rightIcon: isControlPlaneNode(node)
            ? { icon: icon('status:primary-circle'), tooltip: t('control-plane') }
            : undefined,
        }),
      status: r => r(nodeReadyStatus(node)),
      role: r => r(roleLabels.value[node.role]),
      version: r => r(node.version),
      ipAddresses: r => r(node.ips ?? []),
      actions: r =>
        r({
          onClick: () => (selectedNodeId.value = node.id),
          component: NodeActions,
          props: { node },
        }),
    }
  },
  sort: nodeSort,
})
</script>

<style scoped lang="postcss">
.container,
.nodes-table {
  display: flex;
  flex-direction: column;
}

.nodes-table {
  gap: 2.4rem;

  .container {
    gap: 0.8rem;
  }
}
</style>
