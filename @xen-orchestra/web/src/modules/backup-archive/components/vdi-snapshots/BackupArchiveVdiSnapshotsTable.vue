<template>
  <div class="backup-archive-vdi-snapshots-table">
    <UiTitle>{{ t('vdi-snapshots') }}</UiTitle>
    <UiQuerySearchBar v-bind="searchBindings" />
    <VtsTable :state :pagination-bindings sticky="right">
      <thead>
        <tr>
          <HeadCells />
        </tr>
      </thead>
      <VtsTableBody v-slot="{ item: disk }" :items="paginatedDisks" :get-item-id="disk => disk.id">
        <VtsRow :selected="selectedDiskId === disk.id">
          <BodyCells :item="disk" />
        </VtsRow>
      </VtsTableBody>
    </VtsTable>
  </div>
</template>

<script setup lang="ts">
import type { FrontXoVmBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'
import {
  type FrontXoVdiSnapshot,
  useXoVdiSnapshotCollection,
} from '@/modules/vdi/remote-resources/use-xo-vdi-snapshot-collection.ts'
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
import { useBackupArchiveVdiSnapshotColumns } from '@core/tables/column-sets/backup-archive-vdi-snapshot-columns.ts'
import { formatSizeRaw } from '@core/utils/size.util.ts'
import { getStatusSortValue } from '@core/utils/status-sort-value.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

type BackupArchiveDisk = FrontXoVmBackupArchive['disks'][number]

const { disks, isFullBackup } = defineProps<{
  disks: BackupArchiveDisk[]
  isFullBackup: boolean
}>()

const { t } = useI18n()

const selectedDiskId = useRouteQuery('id')

const { getVdiSnapshotById } = useXoVdiSnapshotCollection()

const { items: filteredDisks, searchBindings } = useSearchFilter(() => disks)

const vdiSnapshotSort = useTableSort({
  sortBy: {
    name: (disk: BackupArchiveDisk) => disk.name || t('unknown'),
    sizeOnDisk: (disk: BackupArchiveDisk) => disk.sizeOnDisk,
    delta: (disk: BackupArchiveDisk) => getStatusSortValue(disk.isDifferencing),
  },
  defaultSort: { columnId: 'name', direction: 'asc' },
  queryParam: 'backup-archive-vdi-snapshots.sort',
})

const { pageRecords: paginatedDisks, paginationBindings } = usePagination(
  'backup-archive-vdi-snapshots',
  filteredDisks,
  {
    sort: vdiSnapshotSort,
  }
)

const state = useTableState({
  empty: () => {
    if (disks.length === 0) {
      return isFullBackup ? t('no-vdi-snapshot-in-full-backup') : t('no-data')
    }

    return filteredDisks.value.length === 0 ? { type: 'no-result' } : false
  },
})

const { HeadCells, BodyCells } = useBackupArchiveVdiSnapshotColumns({
  columns: ['name', 'sizeOnDisk', 'delta', 'selectItem'],
  body: (disk: BackupArchiveDisk) => {
    const snapshot = computed(() => getVdiSnapshotById(disk.uuid as FrontXoVdiSnapshot['id']))

    const sizeOnDisk = computed(() => formatSizeRaw(disk.sizeOnDisk, 2))

    return {
      name: r =>
        r({
          label: disk.name || t('unknown'),
          icon: 'object:vdi-snapshot',
          to:
            snapshot.value !== undefined ? { name: '/vdi/[id]/general', params: { id: snapshot.value.id } } : undefined,
        }),
      sizeOnDisk: r => r(sizeOnDisk.value?.value, sizeOnDisk.value?.prefix),
      delta: r => r(disk.isDifferencing ?? []),
      selectItem: r => r(() => (selectedDiskId.value = disk.id)),
    }
  },
  sort: vdiSnapshotSort,
})
</script>

<style scoped lang="postcss">
.backup-archive-vdi-snapshots-table {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
}
</style>
