<template>
  <div class="privilege-scope-vms-table">
    <VtsQueryBuilder v-if="visibleVms.length > 0" v-bind="searchBindings" :schema />
    <VtsTable :state :pagination-bindings :selection-bindings="readonly ? undefined : selectionBindings">
      <thead>
        <tr>
          <HeadCells />
        </tr>
      </thead>
      <VtsTableBody v-slot="{ item: vm }" :items="paginatedVms" :get-item-id="vm => vm.id">
        <VtsRow>
          <BodyCells :item="vm" />
        </VtsRow>
      </VtsTableBody>
    </VtsTable>
  </div>
</template>

<script lang="ts" setup>
import type { VmFilterableData } from '@/modules/vm/composables/use-vm-enhanced-data.composable.ts'
import { useVmQueryBuilder } from '@/modules/vm/composables/use-vm-query-builder.composable.ts'
import { useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useTableSelection } from '@core/composables/table-selection.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useVmColumns } from '@core/tables/column-sets/vm-columns.ts'
import { logicNot } from '@vueuse/math'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { visibleIds, readonly = false } = defineProps<{
  visibleIds?: string[]
  readonly?: boolean
}>()

const selectedIds = defineModel<string[]>('selectedIds', { default: () => [] })

const { t } = useI18n()

const { vms, areVmsReady, hasVmFetchError } = useXoVmCollection()

const visibleVms = computed(() =>
  visibleIds === undefined ? vms.value : vms.value.filter(vm => visibleIds.includes(vm.id))
)

const {
  items: filteredVms,
  searchBindings,
  schema,
  getDisplayData,
} = useVmQueryBuilder('privilege-scope-vms', visibleVms, {
  ignoreRoute: true,
})

const state = useTableState({
  busy: logicNot(areVmsReady),
  error: hasVmFetchError,
  empty: () =>
    visibleVms.value.length === 0
      ? t('no-vm-detected')
      : filteredVms.value.length === 0
        ? { type: 'no-result' }
        : false,
})

const { pageRecords: paginatedVms, paginationBindings } = usePagination('privilege-scope-vms', filteredVms, {
  ignoreRoute: true,
})

const { pageSelectionModel, isSelected, toggleSelection, selectionBindings } = useTableSelection({
  items: visibleVms,
  filteredItems: filteredVms,
  pageItems: paginatedVms,
  getItemId: (vm): string => vm.id,
  selectedIds,
})

const { HeadCells, BodyCells } = useVmColumns({
  columns: ['checkbox', 'vm', 'ipAddresses', 'vcpus', 'ram', 'diskSpace', 'tags'],
  head: () => ({
    checkbox: r => (readonly ? r() : r(pageSelectionModel)),
  }),
  body: (vm: VmFilterableData) => {
    const displayVm = computed(() => getDisplayData(vm))

    return {
      checkbox: r => (readonly ? r() : r({ selected: isSelected(vm.id), onToggle: () => toggleSelection(vm.id) })),
      vm: r =>
        r({
          label: vm.name_label,
          to: { name: '/vm/[id]/dashboard', params: { id: vm.id } },
          icon: displayVm.value.vmIcon,
        }),
      ipAddresses: r => r(vm.ipAddresses),
      vcpus: r => r(vm.CPUs.number),
      ram: r => r(displayVm.value.formattedRam.value, displayVm.value.formattedRam.prefix),
      diskSpace: r => r(displayVm.value.formattedDiskSpace.value, displayVm.value.formattedDiskSpace.unit),
      tags: r => r(vm.tags),
    }
  },
})
</script>

<style lang="postcss" scoped>
.privilege-scope-vms-table {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
}
</style>
