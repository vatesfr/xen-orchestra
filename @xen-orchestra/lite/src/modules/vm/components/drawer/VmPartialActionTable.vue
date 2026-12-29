<template>
  <VtsTable :state :pagination-bindings>
    <thead>
      <tr>
        <HeadCells />
      </tr>
    </thead>
    <VtsTableBody v-slot="{ item: vm }" :items="paginatedVms" :get-item-id="vm => vm.$ref">
      <VtsRow>
        <BodyCells :item="vm" />
      </VtsRow>
    </VtsTableBody>
  </VtsTable>
</template>

<script lang="ts" setup>
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { getVmIcon } from '@/modules/vm/utils/vm.util.ts'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { defineColumns } from '@core/packages/table'
import { useLinkColumn } from '@core/tables/column-definitions/link-column.ts'
import { useTextColumn } from '@core/tables/column-definitions/text-column.ts'
import { useI18n } from 'vue-i18n'

const { vms, getReason } = defineProps<{
  vms: XenApiVm[]
  getReason?: (vm: XenApiVm) => string | undefined
}>()

const { t } = useI18n()

const state = useTableState({
  empty: () => (vms.length === 0 ? t('no-vm-detected') : false),
})

const { pageRecords: paginatedVms, paginationBindings } = usePagination('vm-partial-action', () => vms, {
  ignoreRoute: true,
})

const useVmPartialActionColumns = defineColumns(() => ({
  vm: useLinkColumn({ headerLabel: () => t('vm'), flexible: true }),
  reason: useTextColumn({ headerLabel: () => t('reason') }),
}))

const { HeadCells, BodyCells } = useVmPartialActionColumns({
  columns: getReason === undefined ? ['vm'] : ['vm', 'reason'],
  body: (vm: XenApiVm) => ({
    vm: r =>
      r({
        label: vm.name_label,
        to: { name: '/vm/[uuid]/dashboard', params: { uuid: vm.uuid } },
        icon: getVmIcon(vm),
      }),
    reason: r => r(getReason?.(vm) ?? ''),
  }),
})
</script>
