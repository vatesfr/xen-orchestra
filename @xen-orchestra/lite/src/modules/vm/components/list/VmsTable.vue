<template>
  <div class="vms-table">
    <UiTitle>
      {{ t('vms') }}
    </UiTitle>
    <div class="filters">
      <VtsQueryBuilder v-bind="searchBindings" :schema />
      <VmsBulkActions :vms="selectedVms" />
    </div>
    <div class="container">
      <VtsTable :state :pagination-bindings :selection-bindings sticky="right">
        <thead>
          <tr>
            <HeadCells />
          </tr>
        </thead>
        <VtsTableBody v-slot="{ item: vm }" :items="paginatedVms" :get-item-id="vm => vm.$ref">
          <VtsRow :selected="selectedVmId === vm.uuid">
            <BodyCells :item="vm" />
          </VtsRow>
        </VtsTableBody>
      </VtsTable>
    </div>
  </div>
</template>

<script lang="ts" setup>
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import VmActions from '@/modules/vm/components/actions/VmActions.vue'
import VmsBulkActions from '@/modules/vm/components/list/VmsBulkActions.vue'
import type { VmFilterableData } from '@/modules/vm/composables/vm-enhanced-data.composable.ts'
import { useVmQueryBuilder } from '@/modules/vm/composables/vm-query-builder.composable.ts'
import { getVmIcon } from '@/modules/vm/utils/vm.util.ts'
import { usePageTitleStore } from '@/stores/page-title.store.ts'
import { useVbdStore } from '@/stores/xen-api/vbd.store.ts'
import { useVdiStore } from '@/stores/xen-api/vdi.store.ts'
import { useVmGuestMetricsStore } from '@/stores/xen-api/vm-guest-metrics.store.ts'
import { useVmMetricsStore } from '@/stores/xen-api/vm-metrics.store.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useTableSelection } from '@core/composables/table-selection.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useTableSort } from '@core/packages/table'
import { useVmColumns } from '@core/tables/column-sets/vm-columns.ts'
import { renderBodyCell } from '@core/tables/helpers/render-body-cell.ts'
import { getNonEmptyTags } from '@core/utils/non-empty-tags.util.ts'
import { formatSizeRaw } from '@core/utils/size.util.ts'
import { logicAnd, logicNot, logicOr } from '@vueuse/math'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { vms, busy, error } = defineProps<{
  vms: XenApiVm[]
  busy?: boolean
  error?: boolean
}>()

const { isReady: areVmMetricsReady, hasError: hasVmMetricsError } = useVmMetricsStore().subscribe()
const { isReady: areGuestMetricsReady, hasError: hasGuestMetricsError } = useVmGuestMetricsStore().subscribe()
const { isReady: areVbdsReady, hasError: hasVbdError } = useVbdStore().subscribe()
const { isReady: areVdisReady, hasError: hasVdiError } = useVdiStore().subscribe()

const isReady = logicAnd(() => !busy, areVmMetricsReady, areGuestMetricsReady, areVbdsReady, areVdisReady)

const hasError = logicOr(() => error, hasVmMetricsError, hasGuestMetricsError, hasVbdError, hasVdiError)

const { t } = useI18n()
const titleStore = usePageTitleStore()

const selectedVmId = useRouteQuery('id')

const { items: filteredVms, searchBindings, schema } = useVmQueryBuilder('vms', () => vms)

const vmSort = useTableSort({
  sortBy: {
    vm: (vm: VmFilterableData) => vm.name_label,
    ipAddresses: (vm: VmFilterableData) => vm.ipAddresses[0],
    vcpus: (vm: VmFilterableData) => vm.vcpus,
    ram: (vm: VmFilterableData) => vm.ramSize,
    diskSpace: (vm: VmFilterableData) => vm.diskSpaceSize,
    tags: (vm: VmFilterableData) => getNonEmptyTags(vm.tags)[0],
  },
  defaultSort: { columnId: 'vm', direction: 'asc' },
  queryParam: 'vms.sort',
})

const { pageRecords: paginatedVms, paginationBindings } = usePagination('vms', filteredVms, { sort: vmSort })

const {
  selectedItems: selectedVms,
  pageSelectionModel,
  isSelected,
  toggleSelection,
  selectionBindings,
} = useTableSelection({
  items: () => vms,
  filteredItems: filteredVms,
  pageItems: paginatedVms,
  getItemId: vm => vm.$ref,
})

titleStore.setCount(() => selectedVms.value.length)

const state = useTableState({
  busy: logicNot(isReady),
  error: hasError,
  empty: () =>
    vms.length === 0 ? t('no-vm-detected') : filteredVms.value.length === 0 ? { type: 'no-result' } : false,
})

const { HeadCells, BodyCells } = useVmColumns({
  columns: ['checkbox', 'vm', 'ipAddresses', 'vcpus', 'ram', 'diskSpace', 'tags', 'actions'],
  head: () => ({
    checkbox: r => r(pageSelectionModel),
  }),
  body: (vm: VmFilterableData) => {
    const ram = computed(() => formatSizeRaw(vm.ramSize, 1))
    const diskSpace = computed(() => formatSizeRaw(vm.diskSpaceSize, 1))

    return {
      checkbox: r =>
        r({
          selected: isSelected(vm.$ref),
          onToggle: () => toggleSelection(vm.$ref),
        }),
      vm: r =>
        r({
          label: vm.name_label,
          to: { name: '/vm/[uuid]/dashboard', params: { uuid: vm.uuid } },
          icon: getVmIcon(vm),
        }),
      ipAddresses: r => r(vm.ipAddresses),
      vcpus: r => (vm.vcpus ? r(vm.vcpus) : renderBodyCell()),
      ram: r => (ram.value.value ? r(ram.value.value, ram.value.prefix) : renderBodyCell()),
      diskSpace: r => r(diskSpace.value.value, diskSpace.value.prefix),
      tags: r => r(vm.tags),
      actions: r =>
        r({
          onClick: () => (selectedVmId.value = vm.uuid),
          component: VmActions,
          props: { vm },
        }),
    }
  },
  sort: vmSort,
})
</script>

<style lang="postcss" scoped>
.vms-table {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;

  .filters,
  .container {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }
}
</style>
