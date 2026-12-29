<template>
  <div class="pool-host-internal-networks-table">
    <UiTitle>
      {{ t('host-internal-networks') }}
      <template #action>
        <slot name="title-actions" />
      </template>
    </UiTitle>
    <UiQuerySearchBar v-bind="searchBindings" />
    <div class="container">
      <VtsTable :state :pagination-bindings sticky="right">
        <thead>
          <tr>
            <HeadCells />
          </tr>
        </thead>
        <VtsTableBody v-slot="{ item: network }" :items="paginatedNetworks" :get-item-id="network => network.uuid">
          <VtsRow :selected="selectedNetworkId === network.uuid">
            <BodyCells :item="network" />
          </VtsRow>
        </VtsTableBody>
      </VtsTable>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { XenApiNetwork } from '@/libs/xen-api/xen-api.types.ts'
import NetworkDeleteButton from '@/modules/network/components/actions/delete/NetworkDeleteButton.vue'
import { useNetworkStore } from '@/stores/xen-api/network.store.ts'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import UiQuerySearchBar from '@core/components/ui/query-search-bar/UiQuerySearchBar.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useSearchFilter } from '@core/composables/search-filter.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useTableSort } from '@core/packages/table'
import { useNetworkColumns } from '@core/tables/column-sets/network-columns.ts'
import { logicNot } from '@vueuse/math'
import { useI18n } from 'vue-i18n'

const { networks } = defineProps<{
  networks: XenApiNetwork[]
}>()

defineSlots<{
  'title-actions'(): any
}>()

const { isReady, hasError } = useNetworkStore().subscribe()

const { t } = useI18n()

const selectedNetworkId = useRouteQuery('id')

const getLockingMode = (lockingMode: string) => (lockingMode === 'disabled' ? t('disabled') : t('unlocked'))

const { items: filteredNetworks, searchBindings } = useSearchFilter(() => networks)

const state = useTableState({
  busy: logicNot(isReady),
  error: hasError,
  empty: () =>
    networks.length === 0
      ? t('no-network-detected')
      : filteredNetworks.value.length === 0
        ? { type: 'no-result' }
        : false,
})

const networkSort = useTableSort({
  sortBy: {
    network: (network: XenApiNetwork) => network.name_label,
    description: (network: XenApiNetwork) => network.name_description,
    mtu: (network: XenApiNetwork) => network.MTU,
    defaultLockingMode: (network: XenApiNetwork) => getLockingMode(network.default_locking_mode),
  },
  defaultSort: { columnId: 'network', direction: 'asc' },
  queryParam: 'internal-networks.sort',
})

const { pageRecords: paginatedNetworks, paginationBindings } = usePagination('internal-networks', filteredNetworks, {
  sort: networkSort,
})

const { HeadCells, BodyCells } = useNetworkColumns({
  columns: ['network', 'description', 'mtu', 'defaultLockingMode', 'actions'],
  body: (network: XenApiNetwork) => ({
    network: r => r({ label: network.name_label }),
    description: r => r(network.name_description),
    mtu: r => r(network.MTU),
    defaultLockingMode: r => r(getLockingMode(network.default_locking_mode)),
    actions: r =>
      r({
        onClick: () => (selectedNetworkId.value = network.uuid),
        component: NetworkDeleteButton,
        props: { network },
      }),
  }),
  sort: networkSort,
})
</script>

<style scoped lang="postcss">
.pool-host-internal-networks-table,
.container {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;

  .container {
    gap: 0.8rem;
  }
}
</style>
