<template>
  <div class="storage-repositories-table">
    <UiTitle>
      {{ t('storage-repositories') }}
    </UiTitle>
    <VtsQueryBuilder v-model="filter" :schema />
    <div class="container">
      <VtsTable :state :pagination-bindings sticky="right">
        <thead>
          <tr>
            <HeadCells />
          </tr>
        </thead>
        <VtsTableBody v-slot="{ item: sr }" :items="paginatedSrs" :get-item-id="sr => sr.uuid">
          <VtsRow :selected="selectedSrId === sr.uuid">
            <BodyCells :key="getSrPbdsSignature(sr, scope)" :item="sr" />
          </VtsRow>
        </VtsTableBody>
      </VtsTable>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { XenApiPool, XenApiSr } from '@/libs/xen-api/xen-api.types.ts'
import { useGetPbdsInScope } from '@/modules/storage-repository/composables/sr-utils.composable.ts'
import { useSrConnection } from '@/modules/storage-repository/composables/use-sr-connection.composable.ts'
import { useSrDelete } from '@/modules/storage-repository/composables/use-sr-delete.composable.ts'
import {
  type SrFilterableData,
  useSrQueryBuilder,
} from '@/modules/storage-repository/composables/use-sr-query-builder.composable.ts'
import { useSrStore } from '@/stores/xen-api/sr.store.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { icon, objectIcon } from '@core/icons'
import { useTableSort } from '@core/packages/table'
import { useSrColumns } from '@core/tables/column-sets/sr-columns.ts'
import { type SrScope } from '@core/types/storage-repository.type.ts'
import { shouldShowTargetCount } from '@core/utils/sr.utils.ts'
import { getUsageRatio } from '@core/utils/usage-ratio.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const {
  srs: rawSrs,
  pool,
  scope,
  busy,
  error,
} = defineProps<{
  srs: XenApiSr[]
  pool: XenApiPool
  scope: SrScope
  busy?: boolean
  error?: boolean
}>()

const { t } = useI18n()

const { isReady, hasError } = useSrStore().subscribe()

const selectedSrId = useRouteQuery('id')

const {
  items: filteredSrs,
  filter,
  schema,
} = useSrQueryBuilder('srs', () => rawSrs, {
  pool: () => pool,
  scope: () => scope,
})

const state = useTableState({
  busy: () => busy ?? !isReady.value,
  error: () => error ?? hasError.value,
  empty: () => {
    if (rawSrs.length === 0) {
      return t('no-storage-repository-detected')
    }

    if (filteredSrs.value.length === 0) {
      return { type: 'no-result' }
    }

    return false
  },
})

const { getSrPbdsSignature } = useGetPbdsInScope()

function getPrimaryIcon(sr: SrFilterableData) {
  if (!sr.isDefault) {
    return undefined
  }

  return {
    icon: icon('status:primary-circle'),
    tooltip: t('default-storage-repository'),
  }
}

const getAccessModeLabel = (sr: XenApiSr) => (sr.shared ? t('shared') : t('local'))

const srSort = useTableSort({
  sortBy: {
    storageRepository: (sr: SrFilterableData) => sr.name_label,
    description: (sr: SrFilterableData) => sr.name_description,
    storageFormat: (sr: SrFilterableData) => sr.type,
    accessMode: (sr: SrFilterableData) => getAccessModeLabel(sr),
    usedSpace: (sr: SrFilterableData) => getUsageRatio(sr.physical_utilisation, sr.physical_size),
  },
  defaultSort: { columnId: 'storageRepository', direction: 'asc' },
  queryParam: 'srs.sort',
})

const { pageRecords: paginatedSrs, paginationBindings } = usePagination('srs', filteredSrs, { sort: srSort })

const { HeadCells, BodyCells } = useSrColumns({
  exclude: ['checkbox'],
  body: (sr: SrFilterableData) => {
    const rightIcon = computed(() => getPrimaryIcon(sr))

    const { deleteSrs, canDeleteSrs, isDeletingSrs, deleteSrsErrorMessage } = useSrDelete(() => [sr])

    const {
      connectSrs,
      disconnectSrs,
      canConnectSrs,
      canDisconnectSrs,
      isConnectingSrs,
      isDisconnectingSrs,
      connectSrsErrorMessage,
      disconnectSrsErrorMessage,
      connectionTargetCount,
      disconnectionTargetCount,
    } = useSrConnection({
      srs: () => [sr],
      scope: () => scope,
    })

    const connectLabel = computed(() =>
      shouldShowTargetCount(scope, connectionTargetCount.value)
        ? t('action:connect-n', { n: connectionTargetCount.value })
        : t('action:connect')
    )

    const disconnectLabel = computed(() =>
      shouldShowTargetCount(scope, disconnectionTargetCount.value)
        ? t('action:disconnect-n', { n: disconnectionTargetCount.value })
        : t('action:disconnect')
    )

    return {
      storageRepository: r =>
        r({
          label: sr.name_label,
          icon: objectIcon('sr', sr.status),
          rightIcon: rightIcon.value,
        }),
      description: r => r(sr.name_description),
      storageFormat: r => r(sr.type),
      accessMode: r => r(getAccessModeLabel(sr)),
      usedSpace: r => r(sr.physical_utilisation, sr.physical_size),
      actions: r =>
        r({
          onClick: () => (selectedSrId.value = sr.uuid),
          actions: [
            {
              label: connectLabel.value,
              icon: 'action:connect',
              onClick: () => connectSrs(),
              busy: isConnectingSrs.value,
              disabled: !canConnectSrs.value,
              hint: connectSrsErrorMessage.value,
            },
            {
              label: disconnectLabel.value,
              icon: 'action:disconnect',
              onClick: () => disconnectSrs(),
              busy: isDisconnectingSrs.value,
              disabled: !canDisconnectSrs.value,
              hint: disconnectSrsErrorMessage.value,
            },
            {
              label: t('action:delete'),
              icon: 'action:delete',
              onClick: () => deleteSrs(),
              busy: isDeletingSrs.value,
              disabled: !canDeleteSrs.value,
              hint: deleteSrsErrorMessage.value,
              accent: 'danger',
            },
          ],
        }),
    }
  },
  sort: srSort,
})
</script>

<style scoped lang="postcss">
.storage-repositories-table {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;

  .container,
  .table-actions {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }
}
</style>
