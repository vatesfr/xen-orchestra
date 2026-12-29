<template>
  <div class="vdis-table">
    <UiTitle>
      {{ t('vdis') }}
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
import type { XenApiVbd, XenApiVdi } from '@/libs/xen-api/xen-api.types.ts'
import { getVdiFormat, getVdiIcon } from '@/modules/vdi/utils/vdi.util.ts'
import { useVdiStore } from '@/stores/xen-api/vdi.store.ts'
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

const { vdis, vbds, busy, error } = defineProps<{
  vdis: XenApiVdi[]
  vbds: XenApiVbd[]
  busy?: boolean
  error?: boolean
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
  columns: ['vdi', 'description', 'usedSpace', 'size', 'format', 'selectItem'],
  body: (vdi: XenApiVdi) => {
    const vdiVbds = computed(() => vbds.filter(vbd => vbd.VDI === vdi.$ref))
    const usedSpace = computed(() => formatSizeRaw(getChainPhysicalUsage(vdi), 2))
    const size = computed(() => formatSizeRaw(vdi.virtual_size, 2))
    const format = computed(() => getFormat(vdi))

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
      selectItem: r => r(() => (selectedVdiId.value = vdi.uuid)),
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
