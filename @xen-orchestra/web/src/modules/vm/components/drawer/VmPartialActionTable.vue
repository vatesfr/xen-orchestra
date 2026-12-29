<template>
  <VtsTable :state :pagination-bindings>
    <thead>
      <tr>
        <HeadCells />
      </tr>
    </thead>
    <VtsTableBody v-slot="{ item: vm }" :items="paginatedVms" :get-item-id="vm => vm.id">
      <VtsRow>
        <BodyCells :item="vm" />
      </VtsRow>
    </VtsTableBody>
  </VtsTable>
</template>

<script lang="ts" setup>
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { getVmIcon } from '@/modules/vm/utils/xo-vm.util.ts'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useVmPartialActionColumns } from '@core/tables/column-sets/vm-partial-action-columns.ts'
import { useI18n } from 'vue-i18n'

const { vms, getReason } = defineProps<{
  vms: FrontXoVm[]
  getReason?: (vm: FrontXoVm) => string | undefined
}>()

const { t } = useI18n()

const state = useTableState({
  empty: () => (vms.length === 0 ? t('no-vm-detected') : false),
})

const { pageRecords: paginatedVms, paginationBindings } = usePagination('vm-partial-action', () => vms, {
  ignoreRoute: true,
})

const { HeadCells, BodyCells } = useVmPartialActionColumns({
  columns: getReason === undefined ? ['vm'] : ['vm', 'reason'],
  body: (vm: FrontXoVm) => ({
    vm: r =>
      r({ label: vm.name_label, to: { name: '/vm/[id]/dashboard', params: { id: vm.id } }, icon: getVmIcon(vm) }),
    reason: r => r(getReason?.(vm) ?? ''),
  }),
})
</script>
