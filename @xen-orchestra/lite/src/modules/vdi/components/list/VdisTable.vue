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
        <tbody>
          <VtsRow v-for="vdi of paginatedVdis" :key="vdi.uuid" :selected="selectedVdiId === vdi.uuid">
            <BodyCells :item="vdi" />
          </VtsRow>
        </tbody>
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
import UiQuerySearchBar from '@core/components/ui/query-search-bar/UiQuerySearchBar.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useSearchFilter } from '@core/composables/search-filter.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useVdiColumns } from '@core/tables/column-sets/vdi-columns.ts'
import { compareStrings } from '@core/utils/compare-strings.util.ts'
import { formatSizeRaw } from '@core/utils/size.util.ts'
import { sortByNameDescription } from '@core/utils/sort-by-name-description.util.ts'
import { sortByNameLabel } from '@core/utils/sort-by-name-label.util.ts'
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

const { HeadCells, BodyCells, sortItems } = useVdiColumns({
  id: 'vdis',
  exclude: ['actions'],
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
  sort: {
    vdi: sortByNameLabel,
    description: sortByNameDescription,
    usedSpace: (vdi1, vdi2) => getChainPhysicalUsage(vdi1) - getChainPhysicalUsage(vdi2),
    size: (vdi1, vdi2) => vdi1.virtual_size - vdi2.virtual_size,
    format: (vdi1, vdi2) => compareStrings(getFormat(vdi1), getFormat(vdi2)),
  },
})

const sortedVdis = computed(() => sortItems(filteredVdis.value))

const { pageRecords: paginatedVdis, paginationBindings } = usePagination('vdis', sortedVdis)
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
