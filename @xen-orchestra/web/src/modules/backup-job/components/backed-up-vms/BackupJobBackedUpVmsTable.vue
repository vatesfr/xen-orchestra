<template>
  <div class="backup-job-backed-up-vms-table">
    <UiTitle>
      {{ t('backed-up-vms') }}
    </UiTitle>
    <VtsQueryBuilder v-bind="searchBindings" :schema />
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
  </div>
</template>

<script setup lang="ts">
import { useXoBackedUpVmsUtils } from '@/modules/backup-job/composables/use-xo-backed-up-vms-utils.composable.ts'
import type { FrontXoVmBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import type { BackupLogVmFilterableData } from '@/modules/backup-log/types/xo-backup-log.type.ts'
import { useXoVbdCollection } from '@/modules/vbd/remote-resources/use-xo-vbd-collection.ts'
import { type FrontXoVdi, useXoVdiCollection } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import { type FrontXoVm, useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { getVmIcon } from '@/modules/vm/utils/xo-vm.util.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import { useQueryBuilderFilter } from '@core/packages/query-builder/use-query-builder-filter.ts'
import { useTableSort } from '@core/packages/table'
import { useBackupLogVmColumns } from '@core/tables/column-sets/backup-log-vm-columns.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { formatSizeRaw } from '@core/utils/size.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupJob, busy, error } = defineProps<{
  backupJob: FrontXoVmBackupJob
  busy: boolean
  error: boolean
}>()

const { t } = useI18n()

const { getVmById } = useXoVmCollection()

const { backedUpVms } = useXoBackedUpVmsUtils(() => backupJob.vms)

const { getVbdsByIds } = useXoVbdCollection()

const { getVdiById } = useXoVdiCollection()

function getVmVirtualSize(vm: FrontXoVm) {
  return getVbdsByIds(vm.$VBDs)
    .filter(vbd => !vbd.is_cd_drive)
    .reduce((totalSize, vbd) => totalSize + (getVdiById(vbd.VDI as FrontXoVdi['id'])?.size ?? 0), 0)
}

const vms = computed(() =>
  backedUpVms.value.map(vm => ({
    id: vm.id,
    name: vm.name_label,
    size: getVmVirtualSize(vm),
  }))
)

const { items: filteredVms, searchBindings } = useQueryBuilderFilter<BackupLogVmFilterableData>(
  'backup-job-backed-up-vms',
  () => vms.value
)

const schema = useQueryBuilderSchema<BackupLogVmFilterableData>({
  '': useStringSchema(t('any-property')),
  name: useStringSchema(t('vm')),
})

const vmSort = useTableSort({
  sortBy: {
    vm: (vm: BackupLogVmFilterableData) => vm.name,
    virtualSize: (vm: BackupLogVmFilterableData) => vm.size,
  },
  defaultSort: { columnId: 'vm', direction: 'asc' },
  queryParam: 'backup-job-backed-up-vms.sort',
})

const { pageRecords: paginatedVms, paginationBindings } = usePagination('backup-job-backed-up-vms', filteredVms, {
  sort: vmSort,
})

const state = useTableState({
  busy: () => busy,
  error: () => error,
  empty: () =>
    vms.value.length === 0 ? t('no-vm-detected') : filteredVms.value.length === 0 ? { type: 'no-result' } : false,
})

const { HeadCells, BodyCells } = useBackupLogVmColumns({
  columns: ['vm', 'virtualSize'],
  body: (vm: BackupLogVmFilterableData) => {
    const xoVm = computed(() => getVmById(vm.id))

    const size = computed(() => formatSizeRaw(vm.size, 2))

    return {
      vm: r =>
        r({
          label: vm.name,
          to: { name: '/vm/[id]/dashboard', params: { id: vm.id } },
          icon: getVmIcon(xoVm.value),
        }),
      virtualSize: r => r(size.value?.value, size.value?.prefix),
    }
  },
  sort: vmSort,
})
</script>

<style scoped lang="postcss">
.backup-job-backed-up-vms-table {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;
}
</style>
