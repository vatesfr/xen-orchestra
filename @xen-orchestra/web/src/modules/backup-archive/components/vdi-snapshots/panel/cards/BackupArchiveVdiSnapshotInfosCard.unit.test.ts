import BackupArchiveVdiSnapshotInfosCard from '@/modules/backup-archive/components/vdi-snapshots/panel/cards/BackupArchiveVdiSnapshotInfosCard.vue'
import type { FrontXoVmBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'
import type {
  FrontXoVdiSnapshot,
  useXoVdiSnapshotCollection,
} from '@/modules/vdi/remote-resources/use-xo-vdi-snapshot-collection.ts'
import { createVdiSnapshot } from '@/test/create-vdi-snapshot.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import VtsStatus from '@core/components/status/VtsStatus.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { formatSize } from '@core/utils/size.util.ts'
import { mount } from '@vue/test-utils'
import { computed } from 'vue'

type BackupArchiveDisk = FrontXoVmBackupArchive['disks'][number]

const snapshotsById = new Map<string, FrontXoVdiSnapshot>()

mockModule(import('@/modules/vdi/remote-resources/use-xo-vdi-snapshot-collection.ts'), () => ({
  useXoVdiSnapshotCollection: (() => ({
    useGetVdiSnapshotById: (getId: () => string) => computed(() => snapshotsById.get(getId())),
  })) as unknown as typeof useXoVdiSnapshotCollection,
}))

beforeEach(() => {
  snapshotsById.clear()
})

function mountCard(overrides: Partial<BackupArchiveDisk> = {}) {
  return mount(BackupArchiveVdiSnapshotInfosCard, {
    props: { disk: { id: 'disk-1', name: 'System', uuid: 'disk-1-uuid', ...overrides } as BackupArchiveDisk },
    global: createGlobalTestConfig(),
  })
}

it('shows the name of the disk with its UUID and the snapshot icon', () => {
  const title = mountCard().getComponent(UiPanelCardTitle)

  expect(title.props('label')).toBe('System')
  expect(title.props('id')).toBe('disk-1-uuid')
  expect(title.props('icon')).toBe('object:vdi-snapshot')
})

it('names a disk without name as unknown', () => {
  expect(mountCard({ name: '' }).getComponent(UiPanelCardTitle).props('label')).toBe(t('unknown'))
})

it('shows the size on disk and whether the disk is a delta', () => {
  const wrapper = mountCard({ sizeOnDisk: 1_073_741_824, isDifferencing: true })

  expect(wrapper.text()).toContain(formatSize(1_073_741_824, 2))
  expect(wrapper.getComponent(VtsStatus).props('status')).toBe(true)
})

it('links the title to the page of the snapshot while it still exists', () => {
  snapshotsById.set('disk-1-uuid', createVdiSnapshot({ id: 'disk-1-uuid' as FrontXoVdiSnapshot['id'] }))

  expect(mountCard().getComponent(UiLink).attributes('href')).toBe('/vdi/disk-1-uuid/general')
})

it('does not link the title once the snapshot is deleted', () => {
  expect(mountCard().findComponent(UiLink).exists()).toBe(false)
})
