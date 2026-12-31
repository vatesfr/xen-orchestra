<template>
  <div class="backup-job-source-vm-table">
    <VtsQueryBuilder :schema v-bind="searchBindings" />

    <VtsTable :pagination-bindings :selection-bindings :state>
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

    <UiInfo v-if="errorMessage !== undefined" accent="danger" wrap>{{ errorMessage }}</UiInfo>
  </div>
</template>

<script lang="ts" setup>
import { useBackupJobIdSelection } from '@/modules/backup-job/composables/use-backup-job-id-selection.composable.ts'
import { useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { VmFilterableData } from '@/modules/vm/composables/use-vm-enhanced-data.composable.ts'
import { useVmLastBackupDates } from '@/modules/vm/composables/use-vm-last-backup-dates.composable.ts'
import { useVmQueryBuilder } from '@/modules/vm/composables/use-vm-query-builder.composable.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { formatErrorMessage } from '@/shared/utils/form-error-message.util.ts'
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useVmColumns } from '@core/tables/column-sets/vm-columns.ts'
import { renderLoadingCell } from '@core/tables/helpers/render-loading-cell.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { vms, busy, error } = defineProps<{
  vms: FrontXoVm[]
  busy: boolean
  error?: InputWrapperMessage
}>()

const selectedIds = defineModel<FrontXoVm['id'][]>({ required: true })

const { t } = useI18n()

const {
  items: filteredVms,
  searchBindings,
  schema,
  getDisplayData,
} = useVmQueryBuilder('backup-job-source-vms', () => vms, { ignoreRoute: true })

const { pageRecords: paginatedVms, paginationBindings } = usePagination('backup-job-source-vms', filteredVms, {
  ignoreRoute: true,
})

const { isSelected, toggleSelection, pageSelectionModel, selectionBindings } = useBackupJobIdSelection(
  selectedIds,
  () => vms,
  filteredVms,
  paginatedVms
)

const { getVmLastBackupDate, areBackupLogsReady } = useVmLastBackupDates()

const { getPoolById } = useXoPoolCollection()

const state = useTableState({
  busy: () => busy,
  empty: () =>
    vms.length === 0 ? t('no-vm-detected') : filteredVms.value.length === 0 ? { type: 'no-result' } : false,
})

const errorMessage = computed(() => formatErrorMessage(error))

const { HeadCells, BodyCells } = useVmColumns({
  exclude: ['ipAddresses', 'vcpus', 'ram', 'diskSpace', 'actions'],
  head: () => ({
    checkbox: r => r(pageSelectionModel),
  }),
  body: (vm: VmFilterableData) => ({
    checkbox: r => r({ selected: isSelected(vm.id), onToggle: () => toggleSelection(vm.id) }),
    vm: r => r({ label: vm.name_label, to: `/vm/${vm.id}/dashboard`, icon: getDisplayData(vm).vmIcon }),
    pool: r =>
      r({
        label: getPoolById(vm.$pool)?.name_label ?? vm.$pool,
        to: `/pool/${vm.$pool}/dashboard`,
        icon: 'object:pool',
      }),
    tags: r => r(vm.tags),
    lastBackupDate: r => (areBackupLogsReady.value ? r(getVmLastBackupDate(vm.id)) : renderLoadingCell()),
  }),
})
</script>

<style lang="postcss" scoped>
.backup-job-source-vm-table {
  display: flex;
  flex-direction: column;
  gap: 1.6rem;
}
</style>
