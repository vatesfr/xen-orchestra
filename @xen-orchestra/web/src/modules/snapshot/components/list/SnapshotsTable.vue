<template>
  <div class="snapshots-table">
    <UiTitle>
      {{ t('snapshots') }}
      <template #action>
        <UiButton
          :busy="isRunning"
          :restricted="isRestricted"
          variant="primary"
          accent="brand"
          size="medium"
          left-icon="fa:plus"
          @click="snapshotJob()"
        >
          {{ t('new') }}
        </UiButton>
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
        <VtsTableBody v-slot="{ item: snapshot }" :items="paginatedSnapshots" :get-item-id="snapshot => snapshot.id">
          <VtsRow :selected="selectedSnapshotId === snapshot.id">
            <BodyCells :item="snapshot" />
          </VtsRow>
        </VtsTableBody>
      </VtsTable>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  type FrontXoVmSnapshot,
  useXoVmSnapshotCollection,
} from '@/modules/snapshot/components/remote-resources/use-xo-vm-snapshot-collection.ts'
import { useVmSnapshotDelete } from '@/modules/snapshot/composables/use-vm-snapshot-delete.composable.ts'
import { useVmSnapshotRevert } from '@/modules/snapshot/composables/use-vm-snapshot-revert.composable.ts'
import { useSnapshotTrigger } from '@/modules/snapshot/composables/xo-snapshot-trigger.composable.ts'
import { useXo5VmSnapshotRoute } from '@/modules/snapshot/composables/xo-vm-snapshot-route-xo5.composable.ts'
import { useXoVmSnapshotJob } from '@/modules/vm/jobs/xo-vm-snapshot.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { useTableColumnVisibility, useTableSort } from '@core/packages/table'
import { logicNot } from '@vueuse/math'
import VtsRow from '@xen-orchestra/web-core/components/table/VtsRow.vue'
import VtsTable from '@xen-orchestra/web-core/components/table/VtsTable.vue'
import VtsTableBody from '@xen-orchestra/web-core/components/table/VtsTableBody.vue'
import UiButton from '@xen-orchestra/web-core/components/ui/button/UiButton.vue'
import UiQuerySearchBar from '@xen-orchestra/web-core/components/ui/query-search-bar/UiQuerySearchBar.vue'
import UiTitle from '@xen-orchestra/web-core/components/ui/title/UiTitle.vue'
import { usePagination } from '@xen-orchestra/web-core/composables/pagination.composable.ts'
import { useRouteQuery } from '@xen-orchestra/web-core/composables/route-query.composable.ts'
import { useSearchFilter } from '@xen-orchestra/web-core/composables/search-filter.composable.ts'
import { useTableState } from '@xen-orchestra/web-core/composables/table-state.composable.ts'
import { useSnapshotColumns } from '@xen-orchestra/web-core/tables/column-sets/snapshot-columns.ts'
import { useI18n } from 'vue-i18n'

const { snapshots: rawSnapshots, vm } = defineProps<{
  snapshots: FrontXoVmSnapshot[]
  vm: FrontXoVm
}>()

const { t } = useI18n()

const { areSnapshotsReady, hasSnapshotFetchError } = useXoVmSnapshotCollection()

const { getSnapshotTrigger } = useSnapshotTrigger()

const { buildXo5VmSnapshotRoute } = useXo5VmSnapshotRoute()

const { run: snapshotJob, isRunning, isRestricted } = useXoVmSnapshotJob(() => [vm])

const selectedSnapshotId = useRouteQuery('id')

const { items: filteredSnapshots, searchBindings } = useSearchFilter(() => rawSnapshots)

const state = useTableState({
  busy: logicNot(areSnapshotsReady),
  error: hasSnapshotFetchError,
  empty: () =>
    rawSnapshots.length === 0
      ? t('no-snapshot-detected')
      : filteredSnapshots.value.length === 0
        ? { type: 'no-result' }
        : false,
})

const snapshotColumnVisibility = useTableColumnVisibility('snapshots')

const snapshotSort = useTableSort({
  sortBy: {
    name: (snapshot: FrontXoVmSnapshot) => snapshot.name_label,
    description: (snapshot: FrontXoVmSnapshot) => snapshot.name_description,
    creationDate: (snapshot: FrontXoVmSnapshot) => snapshot.snapshot_time,
    trigger: (snapshot: FrontXoVmSnapshot) => getSnapshotTrigger(snapshot).label,
  },
  defaultSort: { columnId: 'creationDate', direction: 'desc' },
  queryParam: 'snapshots.sort',
  columnVisibility: snapshotColumnVisibility,
})

const { pageRecords: paginatedSnapshots, paginationBindings } = usePagination('snapshots', filteredSnapshots, {
  sort: snapshotSort,
})

const { HeadCells, BodyCells } = useSnapshotColumns({
  columnVisibility: snapshotColumnVisibility,
  alwaysVisible: ['creationDate'],
  body: (snapshot: FrontXoVmSnapshot) => {
    const { deleteVmSnapshots, canDeleteVmSnapshots, isDeletingVmSnapshots, isDeleteVmSnapshotsRestricted } =
      useVmSnapshotDelete(() => [snapshot])

    const { revertVmSnapshot, canRevertVmSnapshot, isRevertingVmSnapshot, isRevertVmSnapshotRestricted } =
      useVmSnapshotRevert(() => snapshot)

    return {
      name: r =>
        r({
          label: snapshot.name_label,
          icon: 'object:vm-snapshot',
          href: buildXo5VmSnapshotRoute(vm.id, snapshot.id),
        }),
      description: r => r(snapshot.name_description),
      creationDate: r => r(snapshot.snapshot_time * 1000),
      trigger: r => r(getSnapshotTrigger(snapshot)),
      actions: r =>
        r({
          onClick: () => (selectedSnapshotId.value = snapshot.id),
          actions: [
            {
              label: t('action:revert-vm-here'),
              icon: 'action:undo',
              onClick: () => revertVmSnapshot(),
              disabled: !canRevertVmSnapshot.value || isDeletingVmSnapshots.value,
              restricted: isRevertVmSnapshotRestricted.value,
              busy: isRevertingVmSnapshot.value,
            },
            {
              label: t('action:delete'),
              icon: 'action:delete',
              onClick: () => deleteVmSnapshots(),
              disabled: !canDeleteVmSnapshots.value || isRevertingVmSnapshot.value,
              restricted: isDeleteVmSnapshotsRestricted.value,
              busy: isDeletingVmSnapshots.value,
              accent: 'danger',
            },
          ],
        }),
    }
  },
  sort: snapshotSort,
})
</script>

<style scoped lang="postcss">
.snapshots-table {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;

  .table-actions,
  .container {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }
}
</style>
