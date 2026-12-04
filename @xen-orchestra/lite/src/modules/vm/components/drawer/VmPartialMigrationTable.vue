<template>
  <VtsTable :state :pagination-bindings>
    <thead>
      <tr>
        <HeadCells />
      </tr>
    </thead>
    <tbody>
      <VtsRow v-for="vm of paginatedVms" :key="vm.$ref">
        <BodyCells :item="vm" />
      </VtsRow>
    </tbody>
  </VtsTable>
</template>

<script lang="ts" setup>
import { isVmOperationPending } from '@/libs/vm.ts'
import { VM_POWER_STATE } from '@/libs/xen-api/xen-api.enums.ts'
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { getVmIcon, isVmMigrationBlocked, MIGRATION_OPERATIONS } from '@/modules/vm/utils/vm.util.ts'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { defineColumns } from '@core/packages/table'
import { useLinkColumn } from '@core/tables/column-definitions/link-column.ts'
import { useTextColumn } from '@core/tables/column-definitions/text-column.ts'
import { useI18n } from 'vue-i18n'

const { vms, withReason } = defineProps<{
  vms: XenApiVm[]
  withReason?: boolean
}>()

const { t } = useI18n()

const state = useTableState({
  empty: () => (vms.length === 0 ? t('no-vm-detected') : false),
})

const { pageRecords: paginatedVms, paginationBindings } = usePagination('vm-partial-migration', () => vms, {
  ignoreRoute: true,
})

function getReason(vm: XenApiVm) {
  if (isVmMigrationBlocked(vm)) {
    return t('job:vm-migrate:blocked-operation')
  }

  if (isVmOperationPending(vm, MIGRATION_OPERATIONS)) {
    return t('job:vm-migrate:in-progress')
  }

  if (vm.power_state !== VM_POWER_STATE.RUNNING) {
    return t('job:vm-migrate:bad-power-state')
  }

  return t('this-vm-cant-be-migrated')
}

const useVmMigrationColumns = defineColumns(() => ({
  vm: useLinkColumn({ headerLabel: () => t('vm'), flexible: true }),
  reason: useTextColumn({ headerLabel: () => t('reason') }),
}))

const { HeadCells, BodyCells } = useVmMigrationColumns({
  exclude: withReason ? [] : ['reason'],
  body: (vm: XenApiVm) => ({
    vm: r =>
      r({
        label: vm.name_label,
        to: { name: '/vm/[uuid]/dashboard', params: { uuid: vm.uuid } },
        icon: getVmIcon(vm),
      }),
    reason: r => r(getReason(vm)),
  }),
})
</script>
