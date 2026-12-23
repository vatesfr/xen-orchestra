<template>
  <div class="networks-table">
    <UiTitle>
      {{ title }}
      <template #action>
        <slot name="title-actions" />
      </template>
    </UiTitle>
    <UiAlert v-if="type === 'internal'" accent="info">{{ t('host-internal-networks-info') }}</UiAlert>
    <VtsQueryBuilder v-bind="searchBindings" :schema />
    <div class="container">
      <VtsTable :state :pagination-bindings sticky="right">
        <thead>
          <tr>
            <HeadCells />
          </tr>
        </thead>
        <VtsTableBody v-slot="{ item: network }" :items="paginatedNetworks" :get-item-id="network => network.id">
          <VtsRow :selected="selectedNetworkId === network.id">
            <BodyCells :item="network" />
          </VtsRow>
        </VtsTableBody>
      </VtsTable>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useNetworkDelete } from '@/modules/network/composables/use-network-delete.composable.ts'
import { useXoNetworkUtils } from '@/modules/network/composables/xo-network-utils.composable.ts'
import type { FrontXoNetwork } from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import {
  getNetworkDefaultLockingModeKey,
  getNetworkRoute,
  getNetworkStatus,
  getNetworkVlan,
} from '@/modules/network/utils/xo-network.util.ts'
import { useXoPifCollection } from '@/modules/pif/remote-resources/use-xo-pif-collection.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { icon } from '@core/icons'
import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import { useQueryBuilderFilter } from '@core/packages/query-builder/use-query-builder-filter.ts'
import { useTableColumnVisibility, useTableSort } from '@core/packages/table'
import { useNetworkColumns } from '@core/tables/column-sets/network-columns.ts'
import { useBooleanSchema } from '@core/utils/query-builder/use-boolean-schema.ts'
import { useNumberSchema } from '@core/utils/query-builder/use-number-schema.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { getStatusSortValue } from '@core/utils/status-sort-value.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const {
  networks: rawNetworks,
  type,
  busy,
  error,
} = defineProps<{
  networks: FrontXoNetwork[]
  busy?: boolean
  error?: boolean
  type?: 'internal' | 'private'
}>()

defineSlots<{
  'title-actions'(): any
}>()

const { t } = useI18n()

const { getPifsByIds, getPifsByNetworkId } = useXoPifCollection()

const selectedNetworkId = useRouteQuery('id')

function getTableConfig() {
  if (type === 'internal') {
    return { getTitle: () => t('host-internal-networks'), filterId: 'inw', paginationId: 'internal-networks' }
  }

  if (type === 'private') {
    return { getTitle: () => t('private-network', 2), filterId: 'pnw', paginationId: 'private-networks' }
  }

  return { getTitle: () => t('networks'), filterId: 'nw', paginationId: 'networks' }
}

const tableConfig = getTableConfig()

const title = computed(() => tableConfig.getTitle())

const { items: filteredNetworks, searchBindings } = useQueryBuilderFilter(tableConfig.filterId, () => rawNetworks)

const schema = useQueryBuilderSchema<FrontXoNetwork>({
  '': useStringSchema(t('any-property')),
  name_label: useStringSchema(t('name')),
  name_description: useStringSchema(t('description')),
  MTU: useNumberSchema(t('mtu')),
  defaultIsLocked: useBooleanSchema(t('default-locking-mode'), {
    true: t('locked'),
    false: t('unlocked'),
  }),
})

const state = useTableState({
  busy: () => busy,
  error: () => error,
  empty: () =>
    rawNetworks.length === 0
      ? t('no-network-detected')
      : filteredNetworks.value.length === 0
        ? { type: 'no-result' }
        : false,
})

const getDefaultLockingMode = (network: FrontXoNetwork) => t(getNetworkDefaultLockingModeKey(network))

const getStatus = (network: FrontXoNetwork) => getNetworkStatus(getPifsByIds(network.PIFs))

const networkColumnVisibility = useTableColumnVisibility(tableConfig.paginationId)

const networkSort = useTableSort({
  sortBy: {
    network: (network: FrontXoNetwork) => network.name_label,
    description: (network: FrontXoNetwork) => network.name_description,
    status: (network: FrontXoNetwork) => getStatusSortValue(getStatus(network)),
    vlan: (network: FrontXoNetwork) => getNetworkVlan(getPifsByNetworkId(network.id)),
    mtu: (network: FrontXoNetwork) => network.MTU,
    defaultLockingMode: (network: FrontXoNetwork) => getDefaultLockingMode(network),
  },
  defaultSort: { columnId: 'network', direction: 'asc' },
  queryParam: `${tableConfig.paginationId}.sort`,
  columnVisibility: networkColumnVisibility,
})

const { pageRecords: paginatedNetworks, paginationBindings } = usePagination(
  tableConfig.paginationId,
  filteredNetworks,
  { sort: networkSort }
)

const { HeadCells, BodyCells } = useNetworkColumns({
  exclude: type === 'internal' ? ['vlan', 'status', 'selectItem'] : ['selectItem'],
  columnVisibility: networkColumnVisibility,
  body: (network: FrontXoNetwork) => {
    const status = computed(() => getStatus(network))
    const { networkVlan, networkDefaultLockingMode } = useXoNetworkUtils(network)

    const { deleteNetworks, isDeletingNetworks, isDeleteNetworksRestricted } = useNetworkDelete(() => [network])

    return {
      network: r =>
        r({
          label: network.name_label,
          icon: icon('object:network'),
          to: getNetworkRoute(network.id),
        }),
      description: r => r(network.name_description),
      status: r => r(status.value),
      vlan: r => r(networkVlan.value),
      mtu: r => r(network.MTU),
      defaultLockingMode: r => r(networkDefaultLockingMode.value),
      actions: r =>
        r({
          onClick: () => (selectedNetworkId.value = network.id),
          actions: [
            {
              label: t('action:delete'),
              icon: 'action:delete',
              onClick: () => deleteNetworks(),
              busy: isDeletingNetworks.value,
              restricted: isDeleteNetworksRestricted.value,
              accent: 'danger',
            },
          ],
        }),
    }
  },
  sort: networkSort,
})
</script>

<style scoped lang="postcss">
.networks-table,
.table-actions,
.container {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;
}

.container,
.table-actions {
  gap: 0.8rem;
}
</style>
