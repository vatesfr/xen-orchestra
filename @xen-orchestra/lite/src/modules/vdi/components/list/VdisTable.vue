<template>
  <div class="vdis-table">
    <UiTitle>
      {{ t('vdis') }}
      <template #action>
        <slot name="title-actions" />
      </template>
    </UiTitle>
    <UiQuerySearchBar v-bind="searchBindings" />
    <div class="container">
      <VtsTable :state :pagination-bindings sticky="right">
        <thead>
          <tr>
            <HeadCells />
          </tr>
        </thead>
        <VtsTableBody v-slot="{ item: vdi }" :items="paginatedVdis" :get-item-id="vdi => vdi.uuid">
          <VtsRow :selected="selectedVdiId === vdi.uuid">
            <BodyCells :item="vdi" />
          </VtsRow>
        </VtsTableBody>
      </VtsTable>
    </div>
  </div>
</template>

<script lang="ts" setup>
import type { XenApiVbd, XenApiVdi, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { useVbdConnection } from '@/modules/vbd/composables/use-vbd-connection.composable.ts'
import { useVbdDetach } from '@/modules/vbd/composables/use-vbd-detach.composable.ts'
import { useVdiDelete } from '@/modules/vdi/composables/use-vdi-delete.composable.ts'
import { useVdiExport } from '@/modules/vdi/composables/use-vdi-export.composable.ts'
import { useVdiMigrate } from '@/modules/vdi/composables/use-vdi-migrate.composable.ts'
import { getVdiFormat, getVdiIcon } from '@/modules/vdi/utils/vdi.util.ts'
import { useVdiStore } from '@/stores/xen-api/vdi.store.ts'
import type { ActionItem } from '@core/tables/column-definitions/action-column.ts'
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
import { useVdiColumns } from '@core/tables/column-sets/vdi-columns.ts'
import { formatSizeRaw } from '@core/utils/size.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { vdis, vbds, vm, busy, error } = defineProps<{
  vdis: XenApiVdi[]
  vbds: XenApiVbd[]
  vm: XenApiVm
  busy?: boolean
  error?: boolean
}>()

defineSlots<{
  'title-actions'(): any
}>()

const { t } = useI18n()

const { getChainPhysicalUsage } = useVdiStore().subscribe()

const selectedVdiId = useRouteQuery('id')

const { items: filteredVdis, searchBindings } = useSearchFilter(() => vdis)

const state = useTableState({
  busy: () => busy,
  error: () => error,
  empty: () =>
    vdis.length === 0 ? t('no-vdi-detected') : filteredVdis.value.length === 0 ? { type: 'no-result' } : false,
})

const getFormat = (vdi: XenApiVdi) => getVdiFormat(vdi.sm_config['image-format'])

const vdiSort = useTableSort({
  sortBy: {
    vdi: (vdi: XenApiVdi) => vdi.name_label,
    description: (vdi: XenApiVdi) => vdi.name_description,
    usedSpace: (vdi: XenApiVdi) => getChainPhysicalUsage(vdi),
    size: (vdi: XenApiVdi) => vdi.virtual_size,
    format: (vdi: XenApiVdi) => getFormat(vdi),
  },
  queryParam: 'vdis.sort',
})

const { pageRecords: paginatedVdis, paginationBindings } = usePagination('vdis', filteredVdis, { sort: vdiSort })

const { HeadCells, BodyCells } = useVdiColumns({
  exclude: ['selectItem'],
  body: (vdi: XenApiVdi) => {
    const vdiVbds = computed(() => vbds.filter(vbd => vbd.VDI === vdi.$ref))
    const usedSpace = computed(() => formatSizeRaw(getChainPhysicalUsage(vdi), 2))
    const size = computed(() => formatSizeRaw(vdi.virtual_size, 2))
    const format = computed(() => getFormat(vdi))

    const { connectionAction } = useVbdConnection({ vbds: () => vdiVbds.value, vm: () => vm })
    const { migrateVdi, canMigrateVdi, isMigratingVdi, migrateVdiErrorMessage } = useVdiMigrate(
      () => vdi,
      () => vm
    )
    const { exportVdi } = useVdiExport(() => vdi)
    const { detachVbds, canDetachVbds, isDetachingVbds, detachVbdsErrorMessage } = useVbdDetach(() => vdiVbds.value)
    const { deleteVdis, canDeleteVdis, isDeletingVdis, deleteVdisErrorMessage } = useVdiDelete(
      () => [vdi],
      () => vm
    )

    return {
      vdi: r =>
        r({
          label: vdi.name_label,
          icon: getVdiIcon(vdiVbds.value),
        }),
      description: r => r(vdi.name_description),
      usedSpace: r => r(usedSpace.value.value, usedSpace.value.prefix),
      size: r => r(size.value.value, size.value.prefix),
      format: r => r(format.value),
      actions: r =>
        r({
          onClick: () => (selectedVdiId.value = vdi.uuid),
          actions: [
            connectionAction.value,
            {
              label: t('action:migrate-vdi-on-sr'),
              icon: 'action:migrate',
              onClick: () => migrateVdi(),
              disabled: !canMigrateVdi.value,
              busy: isMigratingVdi.value,
              hint: canMigrateVdi.value ? undefined : migrateVdiErrorMessage.value,
            },
            {
              label: t('action:import-export'),
              icon: 'action:import-export',
              accent: 'brand',
              children: [{ label: t('action:export-content'), icon: 'action:download', onClick: () => exportVdi() }],
            },
            {
              label: t('action:detach'),
              icon: 'action:detach',
              onClick: () => detachVbds(),
              disabled: !canDetachVbds.value,
              busy: isDetachingVbds.value,
              hint: canDetachVbds.value ? undefined : detachVbdsErrorMessage.value,
            },
            {
              label: t('action:delete'),
              icon: 'action:delete',
              onClick: () => deleteVdis(),
              disabled: !canDeleteVdis.value,
              busy: isDeletingVdis.value,
              hint: canDeleteVdis.value ? undefined : deleteVdisErrorMessage.value,
              accent: 'danger',
            },
          ] satisfies ActionItem[],
        }),
    }
  },
  sort: vdiSort,
})
</script>

<style scoped lang="postcss">
.vdis-table,
.container {
  display: flex;
  flex-direction: column;
}
.vdis-table {
  gap: 2.4rem;
  .container {
    gap: 0.8rem;
  }
}
</style>
