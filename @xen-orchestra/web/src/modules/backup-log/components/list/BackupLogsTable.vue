<template>
  <UiTitle>
    {{ t('backup-logs') }}
  </UiTitle>
  <VtsQueryBuilder v-bind="searchBindings" :schema />

  <VtsTable :state :pagination-bindings sticky="right">
    <thead>
      <tr>
        <HeadCells />
      </tr>
    </thead>
    <VtsTableBody v-slot="{ item: log }" :items="paginatedBackupLogs" :get-item-id="log => log.id">
      <VtsRow :selected="selectedBackupLogId === log.id">
        <BodyCells :item="log" />
      </VtsRow>
    </VtsTableBody>
  </VtsTable>
</template>

<script setup lang="ts">
import { useXoBackupJobCollection } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import type { FrontXoBackupLog } from '@/modules/backup-log/remote-resources/use-xo-backup-log-collection.ts'
import type { BackupLogFilterableData } from '@/modules/backup-log/types/xo-backup-log.type.ts'
import { getBackupLogSrIds, getBackupLogVmIds } from '@/modules/backup-log/utils/xo-backup-log.util.ts'
import { useXoSrUtils } from '@/modules/storage-repository/composables/xo-sr-utils.composable.ts'
import { useXoSrCollection } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { useXoVmOperationLabel } from '@/modules/vm/composables/xo-vm-operation-label.composable.ts'
import { useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { getVmIcon } from '@/modules/vm/utils/xo-vm.util.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import { useQueryBuilderFilter } from '@core/packages/query-builder/use-query-builder-filter.ts'
import { useTableSort } from '@core/packages/table'
import { useBackupLogColumns } from '@core/tables/column-sets/backup-log-columns.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { getStatusSortValue } from '@core/utils/status-sort-value.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupLogs, busy, error } = defineProps<{
  backupLogs: FrontXoBackupLog[]
  busy: boolean
  error: boolean
}>()

const { t } = useI18n()

const selectedBackupLogId = useRouteQuery('id')

const { getBackupJobById } = useXoBackupJobCollection()

const { getVmById } = useXoVmCollection()

const { getVmIconTooltip } = useXoVmOperationLabel()

const { getSrById } = useXoSrCollection()

const { getSrStatusIcon } = useXoSrUtils()

const filterableBackupLogs = computed(() =>
  backupLogs.map(log => ({ ...log, jobName: getBackupJobById(log.jobId)?.name }))
)

const { items: filteredBackupLogs, searchBindings } = useQueryBuilderFilter<BackupLogFilterableData>(
  'backup-logs',
  () => filterableBackupLogs.value
)

const schema = useQueryBuilderSchema<BackupLogFilterableData>({
  '': useStringSchema(t('any-property')),
  jobName: useStringSchema(t('job')),
  status: useStringSchema(t('status'), {
    success: t('success'),
    skipped: t('skipped'),
    interrupted: t('interrupted'),
    failure: t('failure'),
    pending: t('in-progress'),
  }),
})

const state = useTableState({
  busy: () => busy,
  error: () => error,
  empty: () =>
    backupLogs.length === 0
      ? t('no-backup-run-available')
      : filteredBackupLogs.value.length === 0
        ? { type: 'no-result' }
        : false,
})

const isVmExpected = (log: BackupLogFilterableData) =>
  getBackupLogVmIds(log).length > 0 || getBackupJobById(log.jobId)?.type === 'backup'

const getFirstVmName = (log: BackupLogFilterableData) =>
  getVmById(getBackupLogVmIds(log)[0])?.name_label ?? (isVmExpected(log) ? t('vm-not-found') : '')

const getFirstSrName = (log: BackupLogFilterableData) => {
  const firstSrId = getBackupLogSrIds(log)[0]

  if (firstSrId === undefined) {
    return ''
  }

  return getSrById(firstSrId)?.name_label ?? firstSrId
}

const backupLogSort = useTableSort({
  sortBy: {
    job: (log: BackupLogFilterableData) => log.jobName ?? t('untitled'),
    backupDate: (log: BackupLogFilterableData) => log.start,
    vm: (log: BackupLogFilterableData) => getFirstVmName(log),
    sr: (log: BackupLogFilterableData) => getFirstSrName(log),
    status: (log: BackupLogFilterableData) => getStatusSortValue(log.status),
  },
  defaultSort: { columnId: 'backupDate', direction: 'desc' },
  queryParam: 'backup-logs.sort',
})

const { pageRecords: paginatedBackupLogs, paginationBindings } = usePagination('backup-logs', filteredBackupLogs, {
  sort: backupLogSort,
})

const { HeadCells, BodyCells } = useBackupLogColumns({
  columns: ['job', 'backupDate', 'vm', 'sr', 'status', 'selectItem'],
  body: (log: BackupLogFilterableData) => {
    const vmIds = computed(() => getBackupLogVmIds(log))

    const firstVm = computed(() => getVmById(vmIds.value[0]))

    const vmLabel = computed(() => getFirstVmName(log))

    const srIds = computed(() => getBackupLogSrIds(log))

    const firstSr = computed(() => (srIds.value[0] !== undefined ? getSrById(srIds.value[0]) : undefined))

    const srLabel = computed(() => getFirstSrName(log))

    return {
      job: r =>
        r({
          label: log.jobName ?? t('untitled'),
          to: { name: '/admin/backup-job/[id]/logs', params: { id: log.jobId } },
          icon: 'object:backup-job',
        }),
      backupDate: r => r(log.start),
      vm: r => {
        if (firstVm.value !== undefined) {
          return r({
            label: vmLabel.value,
            to: { name: '/vm/[id]/dashboard', params: { id: firstVm.value.id } },
            icon: getVmIcon(firstVm.value),
            iconTooltip: getVmIconTooltip(firstVm.value),
            extraCount: vmIds.value.length - 1,
          })
        }

        if (isVmExpected(log)) {
          return r({ label: vmLabel.value, icon: 'status:warning-circle', extraCount: vmIds.value.length - 1 })
        }

        return r({ label: '' })
      },
      sr: r =>
        firstSr.value !== undefined
          ? r({
              label: srLabel.value,
              to: { name: '/sr/[id]/general', params: { id: firstSr.value.id } },
              icon: getSrStatusIcon(firstSr.value),
              extraCount: srIds.value.length - 1,
            })
          : r({ label: srLabel.value, extraCount: srIds.value.length - 1 }),
      status: r => r(log.status),
      selectItem: r => r(() => (selectedBackupLogId.value = log.id)),
    }
  },
  sort: backupLogSort,
})
</script>
