<template>
  <div class="proxies-table">
    <UiTitle>
      {{ t('proxies') }}
      <template #action>
        <UiLink size="medium" :href="xo5ProxiesHref">{{ t('deploy-proxy-in-xo-5') }}</UiLink>
      </template>
    </UiTitle>
    <div class="filters">
      <VtsQueryBuilder v-bind="searchBindings" :schema />
      <ProxiesBulkActions :proxies="selectedProxies" />
    </div>

    <VtsTable :state :pagination-bindings :selection-bindings sticky="right">
      <thead>
        <tr>
          <HeadCells />
        </tr>
      </thead>
      <tbody>
        <VtsRow v-for="proxy of paginatedProxies" :key="proxy.id" :selected="selectedProxyId === proxy.id">
          <BodyCells :item="proxy" />
        </VtsRow>
      </tbody>
    </VtsTable>
  </div>
</template>

<script setup lang="ts">
import ProxiesBulkActions from '@/modules/proxy/components/list/ProxiesBulkActions.vue'
import { useXoProxyActions } from '@/modules/proxy/composables/use-xo-proxy-actions.composable.ts'
import { useXoProxyStatus } from '@/modules/proxy/composables/use-xo-proxy-status.composable.ts'
import { useXo5ProxiesRoute } from '@/modules/proxy/composables/xo-proxy-route-xo5.composable.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { getVmIcon } from '@/modules/vm/utils/xo-vm.util.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useTableSelection } from '@core/composables/table-selection.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import { useQueryBuilderFilter } from '@core/packages/query-builder/use-query-builder-filter.ts'
import { useProxyColumns } from '@core/tables/column-sets/proxy-columns.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { useI18n } from 'vue-i18n'

const { proxies, busy, error } = defineProps<{
  proxies: FrontXoProxy[]
  busy: boolean
  error: boolean
}>()

const { t } = useI18n()

const { useGetVmById } = useXoVmCollection()

const { xo5ProxiesHref } = useXo5ProxiesRoute()

const { items: filteredProxies, searchBindings } = useQueryBuilderFilter('proxies', () => proxies)

const selectedProxyId = useRouteQuery('id')

const { pageRecords: paginatedProxies, paginationBindings } = usePagination('proxies', filteredProxies)

const {
  selectedItems: selectedProxies,
  pageSelectionModel,
  isSelected,
  toggleSelection,
  selectionBindings,
} = useTableSelection({
  items: () => proxies,
  filteredItems: filteredProxies,
  pageItems: paginatedProxies,
  getItemId: proxy => proxy.id,
})

const schema = useQueryBuilderSchema<FrontXoProxy>({
  '': useStringSchema(t('any-property')),
  name: useStringSchema(t('name')),
  address: useStringSchema(t('address')),
  version: useStringSchema(t('version')),
})

const state = useTableState({
  busy: () => busy,
  error: () => error,
  empty: () =>
    proxies.length === 0
      ? t('no-proxy-deploy-in-xo-5')
      : filteredProxies.value.length === 0
        ? { type: 'no-result' }
        : false,
})

const { HeadCells, BodyCells } = useProxyColumns({
  head: () => ({
    checkbox: r => r(pageSelectionModel),
  }),
  body: (proxy: FrontXoProxy) => {
    const vm = useGetVmById(() => proxy.vmUuid)

    const { health, updates, updatesState, isUpgradeAvailable } = useXoProxyStatus(() => proxy)

    const { rowActions } = useXoProxyActions(() => proxy, isUpgradeAvailable)

    return {
      checkbox: r =>
        r({
          selected: isSelected(proxy.id),
          onToggle: () => toggleSelection(proxy.id),
        }),
      proxy: r => r(proxy.name, { leftIcon: { icon: 'object:proxy' } }),
      address: r => r(proxy.address ?? t('vm-ip-address')),
      vm: r => {
        if (proxy.vmUuid === undefined) {
          return r({ label: '' })
        }

        return r({
          label: vm.value?.name_label ?? t('unknown'),
          to: vm.value ? { name: '/vm/[id]/dashboard', params: { id: vm.value.id } } : undefined,
          icon: getVmIcon(vm.value),
        })
      },
      version: r => r(proxy.version ?? ''),
      status: r => r(health.value.label, health.value.accent),
      updates: r => (updatesState.value === 'unreachable' ? r([]) : r(updates.value.label, updates.value.accent)),
      actions: r => r({ onClick: () => (selectedProxyId.value = proxy.id), actions: rowActions.value }),
    }
  },
})
</script>

<style scoped lang="postcss">
.proxies-table {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;

  .filters {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }
}
</style>
