<template>
  <div class="backup-repositories-table">
    <UiTitle>
      {{ t('backup-repositories') }}
      <template #action>
        <slot name="title-actions" />
      </template>
    </UiTitle>
    <div class="filters">
      <VtsQueryBuilder v-bind="searchBindings" :schema />
      <BackupRepositoriesBulkActions :brs="selectedBrs" />
    </div>

    <VtsTable :state :pagination-bindings :selection-bindings sticky="right">
      <thead>
        <tr>
          <HeadCells />
        </tr>
      </thead>
      <VtsTableBody v-slot="{ item: br }" :items="paginatedBrs" :get-item-id="br => br.id">
        <VtsRow :selected="selectedBrId === br.id">
          <BodyCells :item="br" />
        </VtsRow>
      </VtsTableBody>
    </VtsTable>
  </div>
</template>

<script setup lang="ts">
import BackupRepositoriesBulkActions from '@/modules/backup-repository/components/list/BackupRepositoriesBulkActions.vue'
import { useBackupRepositoryForget } from '@/modules/backup-repository/composables/use-backup-repository-forget.composable.ts'
import { useEditBackupRepository } from '@/modules/backup-repository/composables/use-edit-backup-repository.composable.ts'
import { useXoBackupRepositoryTypeLabel } from '@/modules/backup-repository/composables/use-xo-backup-repository-type-label.composable.ts'
import { useXoBackupRepositoryBenchmarkJob } from '@/modules/backup-repository/jobs/xo-backup-repository-benchmark.job.ts'
import { useXoBackupRepositoryChangeStateJob } from '@/modules/backup-repository/jobs/xo-backup-repository-change-state.job.ts'
import { useXoBackupRepositoryReclaimSpaceJob } from '@/modules/backup-repository/jobs/xo-backup-repository-reclaim-space.job.ts'
import type { FrontXoBackupRepository } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { getBackupRepositoryType } from '@/modules/backup-repository/utils/xo-backup-repository-type.util.ts'
import {
  getBackupRepositoryIcon,
  getBackupRepositoryStatus,
} from '@/modules/backup-repository/utils/xo-backup-repository.util.ts'
import { useXoProxyCollection } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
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
import { useBackupRepositoryColumns } from '@core/tables/column-sets/backup-repository-columns.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { getStatusSortValue } from '@core/utils/status-sort-value.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { brs, busy, error } = defineProps<{
  brs: FrontXoBackupRepository[]
  busy: boolean
  error: boolean
}>()

defineSlots<{
  'title-actions'?(): any
}>()

const { t } = useI18n()

const { getProxyById } = useXoProxyCollection()

const { items: filteredBrs, searchBindings } = useQueryBuilderFilter('brs', () => brs)

const selectedBrId = useRouteQuery('id')

const schema = useQueryBuilderSchema<FrontXoBackupRepository>({
  '': useStringSchema(t('any-property')),
  name: useStringSchema(t('name')),
  url: useStringSchema(t('url')),
})

const state = useTableState({
  busy: () => busy,
  error: () => error,
  empty: () =>
    brs.length === 0
      ? t('no-backup-repository-detected')
      : filteredBrs.value.length === 0
        ? { type: 'no-result' }
        : false,
})

const { getBackupRepositoryTypeLabel } = useXoBackupRepositoryTypeLabel()

const getBrTypeLabel = (br: FrontXoBackupRepository) => getBackupRepositoryTypeLabel(getBackupRepositoryType(br.url))

const getProxyName = (br: FrontXoBackupRepository) => (br.proxy ? getProxyById(br.proxy)?.name : undefined)

const backupRepositorySort = useTableSort({
  sortBy: {
    backupRepository: (br: FrontXoBackupRepository) => br.name,
    status: (br: FrontXoBackupRepository) => getStatusSortValue(getBackupRepositoryStatus(br)),
    type: (br: FrontXoBackupRepository) => getBrTypeLabel(br),
    proxy: (br: FrontXoBackupRepository) => getProxyName(br),
  },
  queryParam: 'brs.sort',
})

const { pageRecords: paginatedBrs, paginationBindings } = usePagination('brs', filteredBrs, {
  sort: backupRepositorySort,
})

const {
  selectedItems: selectedBrs,
  pageSelectionModel,
  isSelected,
  toggleSelection,
  selectionBindings,
} = useTableSelection({
  items: () => brs,
  filteredItems: filteredBrs,
  pageItems: paginatedBrs,
  getItemId: br => br.id,
})

const { HeadCells, BodyCells } = useBackupRepositoryColumns({
  head: () => ({
    checkbox: r => r(pageSelectionModel),
  }),
  body: (br: FrontXoBackupRepository) => {
    const typeLabel = computed(() => getBrTypeLabel(br))

    const proxyName = computed(() => getProxyName(br))

    const {
      editBackupRepository,
      canEditBackupRepository,
      isEditingBackupRepository,
      editBackupRepositoryErrorMessage,
    } = useEditBackupRepository(() => br)

    const {
      run: benchmarkBackupRepository,
      canRun: canBenchmarkBackupRepository,
      isRunning: isBenchmarkingBackupRepository,
      errorMessage: benchmarkBackupRepositoryErrorMessage,
    } = useXoBackupRepositoryBenchmarkJob(() => [br])

    const {
      run: reclaimBackupRepositorySpace,
      canRun: canReclaimBackupRepositorySpace,
      isRunning: isReclaimingBackupRepositorySpace,
      errorMessage: reclaimBackupRepositorySpaceErrorMessage,
    } = useXoBackupRepositoryReclaimSpaceJob(() => [br])

    const {
      run: changeBackupRepositoriesState,
      canRun: canChangeBackupRepositoriesState,
      isRunning: isChangingBackupRepositoriesState,
      errorMessage: changeBackupRepositoriesStateErrorMessage,
    } = useXoBackupRepositoryChangeStateJob(
      () => [br],
      () => !br.enabled
    )

    const {
      forgetBackupRepositories,
      canForgetBackupRepositories,
      isForgettingBackupRepositories,
      forgetBackupRepositoriesErrorMessage,
    } = useBackupRepositoryForget(() => [br])

    return {
      checkbox: r =>
        r({
          selected: isSelected(br.id),
          onToggle: () => toggleSelection(br.id),
        }),
      backupRepository: r =>
        r({
          label: br.name,
          to: { name: '/admin/backup-repository/[id]/general', params: { id: br.id } },
          icon: getBackupRepositoryIcon(br, getBackupRepositoryType(br.url)),
        }),
      status: r => r(getBackupRepositoryStatus(br)),
      type: r => r(typeLabel.value),
      proxy: r => (proxyName.value ? r(proxyName.value, { leftIcon: { icon: 'object:proxy' } }) : r('')),
      actions: r =>
        r({
          onClick: () => (selectedBrId.value = br.id),
          actions: [
            {
              label: br.enabled ? t('action:disable') : t('action:connect'),
              icon: br.enabled ? 'action:disable' : 'action:connect',
              onClick: () => changeBackupRepositoriesState(),
              disabled: !canChangeBackupRepositoriesState.value,
              busy: isChangingBackupRepositoriesState.value,
              hint: changeBackupRepositoriesStateErrorMessage.value,
            },
            {
              label: t('action:edit'),
              icon: 'action:edit',
              onClick: () => editBackupRepository(),
              busy: isEditingBackupRepository.value,
              disabled: !canEditBackupRepository.value,
              hint: editBackupRepositoryErrorMessage.value,
            },
            {
              label: t('action:test-speed'),
              icon: 'action:scan',
              onClick: () => benchmarkBackupRepository(),
              disabled: !canBenchmarkBackupRepository.value,
              busy: isBenchmarkingBackupRepository.value,
              hint: benchmarkBackupRepositoryErrorMessage.value,
            },
            {
              label: t('action:reclaim-space'),
              icon: 'action:reclaim-space',
              onClick: () => reclaimBackupRepositorySpace(),
              disabled: !canReclaimBackupRepositorySpace.value,
              busy: isReclaimingBackupRepositorySpace.value,
              hint: reclaimBackupRepositorySpaceErrorMessage.value,
            },
            {
              label: t('action:forget'),
              icon: 'action:forget',
              onClick: () => forgetBackupRepositories(),
              disabled: !canForgetBackupRepositories.value,
              busy: isForgettingBackupRepositories.value,
              hint: forgetBackupRepositoriesErrorMessage.value,
              accent: 'danger',
              separator: true,
            },
          ],
        }),
    }
  },
  sort: backupRepositorySort,
})
</script>

<style scoped lang="postcss">
.backup-repositories-table {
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
