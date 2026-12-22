<template>
  <VtsTable :state :pagination-bindings :selection-bindings>
    <thead>
      <tr>
        <HeadCells />
      </tr>
    </thead>
    <tbody>
      <VtsRow v-for="row of pageRows" :key="row.path" :selected="getState(row).checked">
        <BodyCells :item="row" />
      </VtsRow>
    </tbody>
  </VtsTable>
</template>

<script lang="ts" setup>
import VmBackupArchiveRestoreFileNameCell from '@/modules/backup-archive/components/form/files/VmBackupArchiveRestoreFileNameCell.vue'
import {
  type BackupArchiveFileRow,
  useBackupArchiveFilesSelection,
} from '@/modules/backup-archive/composables/use-backup-archive-files-selection.composable.ts'
import type { BackupArchiveSelectedItem } from '@/modules/backup-archive/utils/xo-backup-archive-files.util.ts'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useVmBackupArchiveRestoreFileColumns } from '@core/tables/column-sets/vm-backup-archive-restore-file-columns.ts'
import { h, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const { rows, busy, error } = defineProps<{
  rows: BackupArchiveFileRow[]
  busy: boolean
  error: boolean
}>()

const emit = defineEmits<{
  open: [row: BackupArchiveFileRow]
}>()

const selection = defineModel<BackupArchiveSelectedItem[]>({ required: true })

const { t } = useI18n()

const {
  pageRecords: pageRows,
  paginationBindings,
  goToFirstPage,
} = usePagination('vm-backup-archive-restore-files', () => rows, { ignoreRoute: true })

watch(
  () => rows,
  () => goToFirstPage()
)

const { getState, toggle, pageSelectionModel, selectionBindings } = useBackupArchiveFilesSelection(
  selection,
  () => rows,
  pageRows
)

function isSelected(row: BackupArchiveFileRow) {
  const { checked, partial } = getState(row)

  if (checked) {
    return true
  }

  return partial ? undefined : false
}

const state = useTableState({
  busy: () => busy,
  error: () => error,
  empty: () => (rows.length === 0 ? t('no-file-detected') : false),
})

const { HeadCells, BodyCells } = useVmBackupArchiveRestoreFileColumns({
  head: () => ({
    checkbox: r => r(pageSelectionModel),
  }),
  body: (row: BackupArchiveFileRow) => ({
    checkbox: r => r({ selected: isSelected(row), disabled: getState(row).inherited, onToggle: () => toggle(row) }),
    name: r =>
      r(h(VmBackupArchiveRestoreFileNameCell, { row, state: getState(row), onOpen: () => emit('open', row) })),
  }),
})
</script>
