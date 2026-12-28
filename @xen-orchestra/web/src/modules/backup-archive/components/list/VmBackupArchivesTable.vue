<template>
  <UiTitle>
    {{ t('vm-backup-archives') }}
  </UiTitle>
  <div class="filters">
    <VtsQueryBuilder v-bind="searchBindings" :schema />
    <BackupArchivesBulkActions :backup-archives="selectedBackupArchives" />
  </div>

  <VtsTable :state :pagination-bindings :selection-bindings sticky="right">
    <thead>
      <tr>
        <HeadCells />
      </tr>
    </thead>
    <VtsTableBody
      v-slot="{ item: backupArchive }"
      :items="paginatedBackupArchives"
      :get-item-id="backupArchive => backupArchive.id"
    >
      <VtsRow :selected="selectedBackupArchiveId === backupArchive.id">
        <BodyCells :item="backupArchive" />
      </VtsRow>
    </VtsTableBody>
  </VtsTable>
</template>

<script setup lang="ts">
import BackupArchivesBulkActions from '@/modules/backup-archive/components/list/BackupArchivesBulkActions.vue'
import { useBackupArchiveDelete } from '@/modules/backup-archive/composables/use-backup-archive-delete.composable.ts'
import { useBackupArchiveHealthCheck } from '@/modules/backup-archive/composables/use-backup-archive-health-check.composable.ts'
import { useRestoreVmBackupArchive } from '@/modules/backup-archive/composables/use-restore-vm-backup-archive.composable.ts'
import type { FrontXoVmBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'
import type { VmBackupArchiveFilterableData } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import { useXoBackupRepositoryParsedUrl } from '@/modules/backup-repository/composables/use-xo-backup-repository-parsed-url.composable.ts'
import { useXoBackupRepositoryCollection } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { getBackupRepositoryIcon } from '@/modules/backup-repository/utils/xo-backup-repository.util.ts'
import { useXoVmOperationLabel } from '@/modules/vm/composables/xo-vm-operation-label.composable.ts'
import { type FrontXoVm, useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { getVmIcon } from '@/modules/vm/utils/xo-vm.util.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useTableSelection } from '@core/composables/table-selection.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import { useQueryBuilderFilter } from '@core/packages/query-builder/use-query-builder-filter.ts'
import { useTableSort } from '@core/packages/table'
import { useVmBackupArchiveColumns } from '@core/tables/column-sets/vm-backup-archive-columns.ts'
import { getNonEmptyTags } from '@core/utils/non-empty-tags.util.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { sortTags } from '@core/utils/sort-tags.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupArchives, busy, error } = defineProps<{
  backupArchives: FrontXoVmBackupArchive[]
  busy: boolean
  error: boolean
}>()

const { t } = useI18n()

const selectedBackupArchiveId = useRouteQuery('id')

const { getVmById } = useXoVmCollection()

const { getVmIconTooltip } = useXoVmOperationLabel()

const { getBackupRepositoryById } = useXoBackupRepositoryCollection()

const filterableBackupArchives = computed(() =>
  backupArchives.map(backupArchive => ({
    ...backupArchive,
    vmName: backupArchive.vm.name_label,
    backupRepositoryName: getBackupRepositoryById(backupArchive.backupRepository)?.name,
  }))
)

const { items: filteredBackupArchives, searchBindings } = useQueryBuilderFilter<VmBackupArchiveFilterableData>(
  'vm-backup-archives',
  () => filterableBackupArchives.value
)

const schema = useQueryBuilderSchema<VmBackupArchiveFilterableData>({
  '': useStringSchema(t('any-property')),
  vmName: useStringSchema(t('vm')),
  backupRepositoryName: useStringSchema(t('backup-repository')),
  tags: useStringSchema(t('tags')),
})

const vmBackupArchiveSort = useTableSort({
  sortBy: {
    date: (backupArchive: VmBackupArchiveFilterableData) => backupArchive.timestamp,
    vm: (backupArchive: VmBackupArchiveFilterableData) =>
      getVmById(backupArchive.vm.uuid as FrontXoVm['id'])?.name_label ?? backupArchive.vmName,
    backupRepository: (backupArchive: VmBackupArchiveFilterableData) =>
      backupArchive.backupRepositoryName ?? backupArchive.backupRepository,
    tags: (backupArchive: VmBackupArchiveFilterableData) => getNonEmptyTags(sortTags(backupArchive.tags))[0],
  },
  defaultSort: { columnId: 'date', direction: 'desc' },
  queryParam: 'vm-backup-archives.sort',
})

const { pageRecords: paginatedBackupArchives, paginationBindings } = usePagination(
  'vm-backup-archives',
  filteredBackupArchives,
  { sort: vmBackupArchiveSort }
)

const {
  selectedItems: selectedBackupArchives,
  pageSelectionModel,
  isSelected,
  toggleSelection,
  selectionBindings,
} = useTableSelection({
  items: () => filterableBackupArchives.value,
  filteredItems: filteredBackupArchives,
  pageItems: paginatedBackupArchives,
  getItemId: backupArchive => backupArchive.id,
})

const state = useTableState({
  busy: () => busy,
  error: () => error,
  empty: () =>
    backupArchives.length === 0
      ? t('no-backup-archive-available')
      : filteredBackupArchives.value.length === 0
        ? { type: 'no-result' }
        : false,
})

const { HeadCells, BodyCells } = useVmBackupArchiveColumns({
  head: () => ({
    checkbox: r => r(pageSelectionModel),
  }),
  body: (backupArchive: VmBackupArchiveFilterableData) => {
    const vm = computed(() => getVmById(backupArchive.vm.uuid as FrontXoVm['id']))

    const br = computed(() => getBackupRepositoryById(backupArchive.backupRepository))

    const parsedBrUrl = useXoBackupRepositoryParsedUrl(() => br.value)

    const {
      deleteBackupArchives,
      canDeleteBackupArchives,
      isDeletingBackupArchives,
      deleteBackupArchivesErrorMessage,
    } = useBackupArchiveDelete(() => [backupArchive])

    const {
      healthCheckBackupArchive,
      canHealthCheckBackupArchive,
      isHealthCheckingBackupArchive,
      healthCheckBackupArchiveErrorMessage,
    } = useBackupArchiveHealthCheck(() => backupArchive)

    const { restoreVmBackupArchive, isRestoreVmBackupArchiveRestricted } = useRestoreVmBackupArchive(
      () => backupArchive
    )

    return {
      checkbox: r =>
        r({
          selected: isSelected(backupArchive.id),
          onToggle: () => toggleSelection(backupArchive.id),
        }),
      date: r => r(backupArchive.timestamp),
      vm: r =>
        vm.value !== undefined
          ? r({
              label: vm.value.name_label,
              to: { name: '/vm/[id]/dashboard', params: { id: vm.value.id } },
              icon: getVmIcon(vm.value),
              iconTooltip: getVmIconTooltip(vm.value),
            })
          : r({ label: backupArchive.vmName, icon: 'object:vm' }),
      backupRepository: r =>
        br.value !== undefined
          ? r({
              label: br.value.name,
              to: { name: '/admin/backup-repository/[id]/general', params: { id: br.value.id } },
              icon: getBackupRepositoryIcon(br.value, parsedBrUrl.value?.type),
            })
          : r({ label: backupArchive.backupRepository }),
      tags: r => r(backupArchive.tags),
      actions: r =>
        r({
          onClick: () => (selectedBackupArchiveId.value = backupArchive.id),
          actions: [
            {
              label: t('action:restore'),
              icon: 'fa:satellite',
              onClick: () => restoreVmBackupArchive(),
              restricted: isRestoreVmBackupArchiveRestricted.value,
            },
            {
              label: t('health-check'),
              icon: 'action:health-check',
              onClick: () => healthCheckBackupArchive(),
              disabled: !canHealthCheckBackupArchive.value,
              busy: isHealthCheckingBackupArchive.value,
              hint: healthCheckBackupArchiveErrorMessage.value,
            },
            {
              label: t('action:delete'),
              icon: 'action:delete',
              onClick: () => deleteBackupArchives(),
              disabled: !canDeleteBackupArchives.value,
              busy: isDeletingBackupArchives.value,
              hint: deleteBackupArchivesErrorMessage.value,
              accent: 'danger',
              separator: true,
            },
          ],
        }),
    }
  },
  sort: vmBackupArchiveSort,
})
</script>

<style scoped lang="postcss">
.filters {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
}
</style>
