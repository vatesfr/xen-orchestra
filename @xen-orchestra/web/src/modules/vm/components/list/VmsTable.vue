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
        <VtsTableBody v-slot="{ item: vm }" :items="paginatedVms" :get-item-id="vm => vm.id">
          <VtsRow :selected="selectedVmId === vm.id">
            <BodyCells :item="vm" />
          </VtsRow>
        </VtsTableBody>
      </VtsTable>
    </div>
  </div>
</template>

<script setup lang="ts">
import VmActions from '@/modules/vm/components/actions/VmActions.vue'
import VmsBulkActions from '@/modules/vm/components/list/VmsBulkActions.vue'
import type { VmFilterableData } from '@/modules/vm/composables/use-vm-enhanced-data.composable.ts'
import { useVmQueryBuilder } from '@/modules/vm/composables/use-vm-query-builder.composable.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useTableSelection } from '@core/composables/table-selection.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useTableColumnVisibility, useTableSort } from '@core/packages/table'
import { useVmColumns } from '@core/tables/column-sets/vm-columns.ts'
import { getNonEmptyTags } from '@core/utils/non-empty-tags.util.ts'
import { sortTags } from '@core/utils/sort-tags.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const {
  vms: rawVms,
  busy,
  error,
} = defineProps<{
  vms: FrontXoVm[]
  busy?: boolean
  error?: boolean
}>()

const { t } = useI18n()

const selectedVmId = useRouteQuery('id')

const { items: filteredVms, searchBindings, schema, getDisplayData } = useVmQueryBuilder('vms', () => rawVms)

const state = useTableState({
  busy: () => busy,
  error: () => error,
  empty: () =>
    rawVms.length === 0 ? t('no-vm-detected') : filteredVms.value.length === 0 ? { type: 'no-result' } : false,
})

const vmColumnVisibility = useTableColumnVisibility('vms')

const vmSort = useTableSort({
  sortBy: {
    vm: (vm: VmFilterableData) => vm.name_label,
    ipAddresses: (vm: VmFilterableData) => vm.ipAddresses[0],
    vcpus: (vm: VmFilterableData) => vm.CPUs.number,
    ram: (vm: VmFilterableData) => vm.ramSize,
    diskSpace: (vm: VmFilterableData) => vm.diskSpaceSize,
    tags: (vm: VmFilterableData) => getNonEmptyTags(sortTags(vm.tags))[0],
  },
  defaultSort: { columnId: 'vm', direction: 'asc' },
  queryParam: 'vms.sort',
  columnVisibility: vmColumnVisibility,
})

const { pageRecords: paginatedVms, paginationBindings } = usePagination('vms', filteredVms, { sort: vmSort })

const {
  selectedItems: selectedVms,
  pageSelectionModel,
  isSelected,
  toggleSelection,
  selectionBindings,
} = useTableSelection({
  items: () => rawVms,
  filteredItems: filteredVms,
  pageItems: paginatedVms,
  getItemId: vm => vm.id,
})

const { HeadCells, BodyCells } = useVmColumns({
  columns: ['checkbox', 'vm', 'ipAddresses', 'vcpus', 'ram', 'diskSpace', 'tags', 'actions'],
  columnVisibility: vmColumnVisibility,
  head: () => ({
    checkbox: r => r(pageSelectionModel),
  }),
  body: (vm: VmFilterableData) => {
    const displayVm = computed(() => getDisplayData(vm))

    return {
      checkbox: r =>
        r({
          selected: isSelected(vm.id),
          onToggle: () => toggleSelection(vm.id),
        }),
      vm: r =>
        r({
          label: vm.name_label,
          to: `/vm/${vm.id}/dashboard`,
          icon: displayVm.value.vmIcon,
          iconTooltip: displayVm.value.vmIconTooltip,
        }),
      ipAddresses: r => r(vm.ipAddresses),
      vcpus: r => r(vm.CPUs.number),
      ram: r => r(displayVm.value.formattedRam.value, displayVm.value.formattedRam.prefix),
      diskSpace: r => r(displayVm.value.formattedDiskSpace.value, displayVm.value.formattedDiskSpace.prefix),
      tags: r => r(sortTags(vm.tags), 'brand'),
      actions: r =>
        r({
          onClick: () => (selectedVmId.value = vm.id),
          component: VmActions,
          props: { vm },
        }),
    }
  },
  sort: vmSort,
})
</script>

<style scoped lang="postcss">
.vms-table,
.filters,
.container {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;
}

.filters,
.container {
  gap: 0.8rem;
}
</style>
