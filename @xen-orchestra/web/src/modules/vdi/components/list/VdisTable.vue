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
        <VtsTableBody v-slot="{ item: vdi }" :items="paginatedVdis" :get-item-id="vdi => vdi.id">
          <VtsRow :selected="selectedVdiId === vdi.id">
            <BodyCells :item="vdi" />
          </VtsRow>
        </VtsTableBody>
      </VtsTable>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useXoSrUtils } from '@/modules/storage-repository/composables/xo-sr-utils.composable.ts'
import { useXoSrCollection } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { useVbdConnection } from '@/modules/vbd/composables/use-vbd-connection.composable.ts'
import { useVbdDelete } from '@/modules/vbd/composables/use-vbd-delete.composable.ts'
import { useXoVbdCollection } from '@/modules/vbd/remote-resources/use-xo-vbd-collection.ts'
import { useVdiDelete } from '@/modules/vdi/composables/use-vdi-delete.composable.ts'
import { useVdiExport } from '@/modules/vdi/composables/use-vdi-export.composable.ts'
import { useVdiMigrate } from '@/modules/vdi/composables/use-vdi-migrate.composable.ts'
import { useVdiPageContext } from '@/modules/vdi/composables/use-vdi-page-context.composable.ts'
import type { FrontXoVdi } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import { getVdiFormat, getVdiIcon } from '@/modules/vdi/utils/xo-vdi.util.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import type { VdiPageContext } from '@/shared/constants.ts'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import UiQuerySearchBar from '@core/components/ui/query-search-bar/UiQuerySearchBar.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useSearchFilter } from '@core/composables/search-filter.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useMapper } from '@core/packages/mapper/use-mapper.ts'
import { useTableSort } from '@core/packages/table'
import { type ActionItem } from '@core/tables/column-definitions/action-column.ts'
import { useVdiColumns } from '@core/tables/column-sets/vdi-columns.ts'
import { CONNECTION_ACTION } from '@core/types/connection.ts'
import { formatSizeRaw } from '@core/utils/size.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { vdis, vm, fromContext, busy, error } = defineProps<{
  vdis: FrontXoVdi[]
  vm?: FrontXoVm
  fromContext: VdiPageContext
  error?: boolean
  busy?: boolean
}>()

defineSlots<{
  'title-actions'(): any
}>()

const { t } = useI18n()

const selectedVdiId = useRouteQuery('id')

const { isFromVm, isFromSr } = useVdiPageContext(() => fromContext)

const { getVbdsByIds, useGetVbdsByIds } = useXoVbdCollection()

const { getSrById, useGetSrById } = useXoSrCollection()

const { getSrStatusIcon } = useXoSrUtils()

const { items: filteredVdis, searchBindings } = useSearchFilter(() => vdis)

const state = useTableState({
  busy: () => busy,
  error: () => error,
  empty: () =>
    vdis.length === 0 ? t('no-vdi-detected') : filteredVdis.value.length === 0 ? { type: 'no-result' } : false,
})

const vdiSort = useTableSort({
  sortBy: {
    vdi: (vdi: FrontXoVdi) => vdi.name_label,
    description: (vdi: FrontXoVdi) => vdi.name_description,
    sr: (vdi: FrontXoVdi) => getSrById(vdi.$SR)?.name_label,
    usedSpace: (vdi: FrontXoVdi) => vdi.chainPhysicalUsage,
    size: (vdi: FrontXoVdi) => vdi.size,
    format: (vdi: FrontXoVdi) => getVdiFormat(vdi.image_format),
  },
  queryParam: 'vdis.sort',
})

const { pageRecords: paginatedVdis, paginationBindings } = usePagination('vdis', filteredVdis, { sort: vdiSort })

const { HeadCells, BodyCells } = useVdiColumns({
  exclude: isFromSr.value ? ['sr', 'selectItem'] : ['selectItem'],
  body: (vdi: FrontXoVdi) => {
    const vbds = useGetVbdsByIds(vdi.$VBDs)

    const sr = useGetSrById(() => vdi.$SR)

    const vbd = computed(() => vbds.value.find(vbd => vbd.VM === vm?.id))

    const usedSpace = computed(() => formatSizeRaw(vdi.chainPhysicalUsage, 2))
    const size = computed(() => formatSizeRaw(vdi.size, 2))
    const format = computed(() => getVdiFormat(vdi.image_format))

    const {
      connectVbds,
      disconnectVbds,
      canConnectVbds,
      canDisconnectVbds,
      isConnectingVbds,
      isDisconnectingVbds,
      connectVbdsErrorMessage,
      disconnectVbdsErrorMessage,
      isConnectVbdsRestricted,
      isDisconnectVbdsRestricted,
    } = useVbdConnection({
      vbds: () => (vbd.value ? [vbd.value] : []),
      vm: () => vm,
    })

    const connectionAction = useMapper(
      () => (vbd.value?.attached ? CONNECTION_ACTION.DISCONNECT : CONNECTION_ACTION.CONNECT),
      () => ({
        connect: {
          label: t('action:connect'),
          icon: 'action:connect',
          onClick: () => connectVbds(),
          disabled: !canConnectVbds.value,
          restricted: isConnectVbdsRestricted.value,
          busy: isConnectingVbds.value,
          hint: canConnectVbds.value ? undefined : connectVbdsErrorMessage.value,
        } satisfies ActionItem,
        disconnect: {
          label: t('action:disconnect'),
          icon: 'action:disconnect',
          onClick: () => disconnectVbds(),
          disabled: !canDisconnectVbds.value,
          restricted: isDisconnectVbdsRestricted.value,
          busy: isDisconnectingVbds.value,
          hint: canDisconnectVbds.value ? undefined : disconnectVbdsErrorMessage.value,
        } satisfies ActionItem,
      }),
      'connect'
    )

    const { deleteVbds, canDeleteVbds, isDeletingVbds, deleteVbdsErrorMessage, isDeleteVbdsRestricted } = useVbdDelete({
      vbds: () => (vbd.value ? [vbd.value] : []),
      vm: () => vm,
    })

    const { deleteVdis, canDeleteVdis, isDeletingVdis, deleteVdisErrorMessage, isDeleteVdisRestricted } = useVdiDelete({
      vdis: () => [vdi],
      vm: () => vm,
    })

    const { exportVdi, isExportingVdi, isExportVdiRestricted } = useVdiExport(() => vdi)

    const { migrateVdi, canMigrateVdi, isMigratingVdi, migrateVdiErrorMessage, isMigrateVdiRestricted } = useVdiMigrate(
      () => vdi
    )

    const runningAction = computed(() => {
      if (isMigratingVdi.value) {
        return 'migrate'
      }
      if (isDeletingVdis.value) {
        return 'delete'
      }
      if (isDeletingVbds.value) {
        return 'detach'
      }
      if (isConnectingVbds.value) {
        return 'connect'
      }
      if (isDisconnectingVbds.value) {
        return 'disconnect'
      }
      return 'none'
    })

    const busyMessage = useMapper(
      runningAction,
      () => ({
        migrate: t('job:vdi-migrate:in-progress'),
        delete: t('job:delete:in-progress'),
        detach: t('job:vdi-detach:in-progress'),
        disconnect: t('job:disconnect:in-progress'),
        connect: t('job:connect:in-progress'),
        none: undefined,
      }),
      'none'
    )

    return {
      vdi: r =>
        r({
          label: vdi.name_label,
          to: {
            name: '/vdi/[id]/general',
            params: { id: vdi.id },
            query: { from: fromContext, vm: vm?.id },
          },
          icon: getVdiIcon(getVbdsByIds(vdi.$VBDs)),
          busy: runningAction.value !== 'none',
          busyTooltip: busyMessage.value,
        }),
      description: r => r(vdi.name_description),
      sr: r =>
        r({
          label: sr.value?.name_label ?? '',
          to: sr.value ? { name: '/sr/[id]/general', params: { id: sr.value.id } } : undefined,
          icon: sr.value ? getSrStatusIcon(sr.value) : undefined,
        }),
      usedSpace: r => r(usedSpace.value.value, usedSpace.value.prefix),
      size: r => r(size.value.value, size.value.prefix),
      format: r => r(format.value),
      actions: r =>
        r({
          onClick: () => (selectedVdiId.value = vdi.id),
          actions: [
            ...(isFromVm.value ? [connectionAction.value] : []),
            {
              label: t('action:migrate-vdi-on-sr'),
              icon: 'action:migrate',
              hint: !canMigrateVdi.value ? migrateVdiErrorMessage.value : undefined,
              onClick: () => migrateVdi(),
              disabled: !canMigrateVdi.value,
              restricted: isMigrateVdiRestricted.value,
              busy: isMigratingVdi.value,
            },
            {
              label: t('action:import-export'),
              icon: 'action:import-export',
              children: [
                {
                  label: t('action:export-content'),
                  icon: 'action:download',
                  onClick: () => exportVdi(),
                  busy: isExportingVdi.value,
                  restricted: isExportVdiRestricted.value,
                },
              ],
            },
            ...(isFromVm.value
              ? [
                  {
                    label: t('action:detach-vdi'),
                    hint: deleteVbdsErrorMessage.value,
                    icon: 'action:detach',
                    onClick: () => deleteVbds(),
                    disabled: !canDeleteVbds.value,
                    restricted: isDeleteVbdsRestricted.value,
                    busy: isDeletingVbds.value,
                  } satisfies ActionItem,
                ]
              : []),
            {
              label: t('action:delete'),
              hint: deleteVdisErrorMessage.value,
              icon: 'action:delete',
              onClick: () => deleteVdis(),
              disabled: !canDeleteVdis.value,
              restricted: isDeleteVdisRestricted.value,
              busy: isDeletingVdis.value,
              accent: 'danger',
            },
          ],
        }),
    }
  },
  sort: vdiSort,
})
</script>

<style scoped lang="postcss">
.vdis-table,
.table-actions,
.container {
  display: flex;
  flex-direction: column;
}

.vdis-table {
  gap: 2.4rem;

  .container,
  .table-actions {
    gap: 0.8rem;
  }
}
</style>
