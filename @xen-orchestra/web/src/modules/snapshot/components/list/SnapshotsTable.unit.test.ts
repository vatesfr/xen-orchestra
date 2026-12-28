import type { useXoBackupJobCollection } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import SnapshotsTable from '@/modules/snapshot/components/list/SnapshotsTable.vue'
import type {
  FrontXoVmSnapshot,
  useXoVmSnapshotCollection,
} from '@/modules/snapshot/components/remote-resources/use-xo-vm-snapshot-collection.ts'
import { createVmSnapshot } from '@/test/create-vm-snapshot.ts'
import { createVm } from '@/test/create-vm.ts'
import { findTableHeaders } from '@/test/find-table-cells.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoRoutes } from '@/test/mock-xo-routes.ts'
import { mockXoScheduleCollection, scheduleCollectionMock } from '@/test/mock-xo-schedule-collection.ts'
import { mockXoTaskUtils } from '@/test/mock-xo-task-utils.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import { describeColumnVisibility } from '@/test/table-column-visibility.ts'
import VtsTableProperties from '@core/components/table/VtsTableProperties.vue'
import { mount } from '@vue/test-utils'
import { nextTick, ref } from 'vue'
import type { Router } from 'vue-router'

mockXoRoutes()

mockXoVmCollection()

mockModule(import('@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'), () => ({
  useXoBackupJobCollection: (() => ({
    getBackupJobById: () => undefined,
  })) as unknown as typeof useXoBackupJobCollection,
}))

mockModule(import('@/modules/snapshot/components/remote-resources/use-xo-vm-snapshot-collection.ts'), () => ({
  useXoVmSnapshotCollection: (() => ({
    areSnapshotsReady: ref(true),
  })) as unknown as typeof useXoVmSnapshotCollection,
}))

mockXoTaskUtils()

mockXoScheduleCollection()

beforeEach(() => {
  vmCollectionMock.reset()
  scheduleCollectionMock.reset()
})

function mountTable(router?: Router) {
  return mount(SnapshotsTable, {
    props: {
      snapshots: [
        createVmSnapshot({
          id: 'snapshot-1' as FrontXoVmSnapshot['id'],
          name_label: 'Before upgrade',
          name_description: 'Nightly',
          snapshot_time: 1_700_000_000,
        }),
        createVmSnapshot({
          id: 'snapshot-2' as FrontXoVmSnapshot['id'],
          name_label: 'After upgrade',
          name_description: 'Weekly',
          snapshot_time: 1_800_000_000,
        }),
      ],
      vm: createVm(),
    },
    global: createGlobalTestConfig({ router }),
  })
}

describeColumnVisibility({
  mountTable,
  tableId: 'snapshots',
  column: { id: 'description', label: t('description') },
  sort: {
    rowLabel: t('name'),
    whileShown: ['Before upgrade', 'After upgrade'],
    onceHidden: ['After upgrade', 'Before upgrade'],
  },
})

it('keeps the name and the creation date, which the snapshots are sorted by, when hiding every column', async () => {
  const wrapper = mountTable()

  wrapper.getComponent(VtsTableProperties).vm.$emit('hideAll')
  await nextTick()

  expect(findTableHeaders(wrapper)).toEqual([t('name'), t('creation-date'), ''])
})
