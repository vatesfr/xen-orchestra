<template>
  <div class="backup-job-source-backup-vm-table">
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
import type { BackupJobMirrorVm } from '@/modules/backup-job/composables/use-backup-job-mirror-vms.composable.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { toVmQueryPreviewItem } from '@/modules/vm/utils/xo-vm-query-preview-item.util.ts'
import { formatErrorMessage } from '@/shared/utils/form-error-message.util.ts'
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import type { QueryBuilderSchema } from '@core/packages/query-builder/types.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useQueryBuilderFilter } from '@core/packages/query-builder/use-query-builder-filter.ts'
import { useBackedUpVmColumns } from '@core/tables/column-sets/backed-up-vm-columns.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { vms, busy, error } = defineProps<{
  vms: BackupJobMirrorVm[]
  busy: boolean
  schema: QueryBuilderSchema
  error?: InputWrapperMessage
}>()

const selectedIds = defineModel<FrontXoVm['id'][]>({ required: true })

const { t } = useI18n()

const { items: filteredVms, searchBindings } = useQueryBuilderFilter('backup-job-source-backup-vms', () => vms, {
  ignoreRoute: true,
})

const { pageRecords: paginatedVms, paginationBindings } = usePagination('backup-job-source-backup-vms', filteredVms, {
  ignoreRoute: true,
})

const { isSelected, toggleSelection, pageSelectionModel, selectionBindings } = useBackupJobIdSelection(
  selectedIds,
  () => vms,
  filteredVms,
  paginatedVms
)

const state = useTableState({
  busy: () => busy,
  empty: () =>
    vms.length === 0
      ? t('no-vm-backup-on-backup-repository')
      : filteredVms.value.length === 0
        ? { type: 'no-result' }
        : false,
})

const errorMessage = computed(() => formatErrorMessage(error))

const { HeadCells, BodyCells } = useBackedUpVmColumns({
  columns: ['checkbox', 'vm', 'backups', 'lastBackupDate'],
  head: () => ({
    checkbox: r => r(pageSelectionModel),
  }),
  body: (vm: BackupJobMirrorVm) => {
    const previewItem = toVmQueryPreviewItem(vm.id, vm.name_label, vm.powerState)

    return {
      checkbox: r => r({ selected: isSelected(vm.id), onToggle: () => toggleSelection(vm.id) }),
      vm: r => r({ label: vm.name_label, to: previewItem.route, icon: previewItem.icon }),
      backups: r => r(vm.backupCount),
      lastBackupDate: r => r(vm.lastBackupDate),
    }
  },
})
</script>

<style lang="postcss" scoped>
.backup-job-source-backup-vm-table {
  display: flex;
  flex-direction: column;
  gap: 1.6rem;
}
</style>
