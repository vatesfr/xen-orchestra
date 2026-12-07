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
      <tbody>
        <VtsRow v-for="vm of paginatedVms" :key="vm.id">
          <BodyCells :item="vm" />
        </VtsRow>
      </tbody>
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
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { objectIcon } from '@core/icons'
import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import { useQueryBuilderFilter } from '@core/packages/query-builder/use-query-builder-filter.ts'
import { useBackupLogVmColumns } from '@core/tables/column-sets/backup-log-vm-columns.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { formatSizeRaw } from '@core/utils/size.util.ts'
import { toLower } from 'lodash-es'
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

function getVmVirtualSize(vm: FrontXoVm | undefined) {
  if (vm === undefined) {
    return undefined
  }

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

const { pageRecords: paginatedVms, paginationBindings } = usePagination('backup-job-backed-up-vms', filteredVms)

const state = useTableState({
  busy: () => busy,
  error: () => error,
  empty: () =>
    vms.value.length === 0 ? t('no-vm-detected') : filteredVms.value.length === 0 ? { type: 'no-result' } : false,
})

const { HeadCells, BodyCells } = useBackupLogVmColumns({
  body: (vm: BackupLogVmFilterableData) => {
    const xoVm = computed(() => getVmById(vm.id))

    const size = computed(() => formatSizeRaw(vm.size, 2))

    return {
      vm: r =>
        xoVm.value !== undefined
          ? r({
              label: vm.name,
              to: { name: '/vm/[id]/dashboard', params: { id: vm.id } },
              icon: objectIcon('vm', toLower(xoVm.value.power_state)),
            })
          : r({ label: vm.name }),
      virtualSize: r => r(size.value?.value, size.value?.prefix),
    }
  },
})
</script>

<style scoped lang="postcss">
.backup-job-backed-up-vms-table {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;
}
</style>
