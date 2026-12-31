import VmBackupArchiveVdisCard from '@/modules/backup-archive/components/list/panel/cards/VmBackupArchiveVdisCard.vue'
import type { FrontXoVmBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'
import type {
  FrontXoVdiSnapshot,
  useXoVdiSnapshotCollection,
} from '@/modules/vdi/remote-resources/use-xo-vdi-snapshot-collection.ts'
import { createVdiSnapshot } from '@/test/create-vdi-snapshot.ts'
import { createVmBackupArchive } from '@/test/create-vm-backup-archive.ts'
import { findTableRows } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsStatus from '@core/components/status/VtsStatus.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { formatSize } from '@core/utils/size.util.ts'
import { mount } from '@vue/test-utils'

const snapshotsById = new Map<string, FrontXoVdiSnapshot>()

mockModule(import('@/modules/vdi/remote-resources/use-xo-vdi-snapshot-collection.ts'), () => ({
  useXoVdiSnapshotCollection: (() => ({
    getVdiSnapshotById: (id: string) => snapshotsById.get(id),
  })) as unknown as typeof useXoVdiSnapshotCollection,
}))

beforeEach(() => {
  snapshotsById.clear()
})

function mountCard(disks: FrontXoVmBackupArchive['disks']) {
  return mount(VmBackupArchiveVdisCard, {
    props: { backupArchive: createVmBackupArchive({ disks }) },
    global: createGlobalTestConfig(),
  })
}

const disk = (id: string, name: string, overrides: Partial<FrontXoVmBackupArchive['disks'][number]> = {}) =>
  ({ id, name, uuid: `${id}-uuid`, ...overrides }) as FrontXoVmBackupArchive['disks'][number]

it('counts the disks of the archive', () => {
  const wrapper = mountCard([disk('disk-1', 'System'), disk('disk-2', 'Data')])

  expect(wrapper.getComponent(UiPanelCardTitle).props('counter')).toBe(2)
})

it('lists every disk with its name, its size on disk and whether it is a delta, in order', () => {
  const wrapper = mountCard([
    disk('disk-1', 'System', { sizeOnDisk: 1_073_741_824, isDifferencing: true }),
    disk('disk-2', '', { sizeOnDisk: 6_144, isDifferencing: false }),
  ])

  expect(findTableRows(wrapper).map(([name, sizeOnDisk]) => [name, sizeOnDisk])).toEqual([
    ['System', formatSize(1_073_741_824, 2)],
    [t('unknown'), formatSize(6_144, 2)],
  ])
  expect(wrapper.findAllComponents(VtsStatus).map(status => status.props('status'))).toEqual([true, false])
})

it('leaves the size on disk and the delta empty for a disk backed up before they were recorded', () => {
  const wrapper = mountCard([disk('disk-1', 'System')])

  expect(findTableRows(wrapper)).toEqual([['System', '', '']])
  expect(wrapper.findComponent(VtsStatus).exists()).toBe(false)
})

describe('link', () => {
  it('links a disk whose snapshot still exists to its page, with the snapshot icon', () => {
    const snapshot = createVdiSnapshot({ id: 'disk-1-uuid' as FrontXoVdiSnapshot['id'] })
    snapshotsById.set(snapshot.id, snapshot)

    const link = mountCard([disk('disk-1', 'System')]).getComponent(UiLink)

    expect(link.text()).toBe('System')
    expect(link.attributes('href')).toBe('/vdi/disk-1-uuid/general')
    expect(link.props('icon')).toBe('object:vdi-snapshot')
  })

  it('shows the name, without link, with the snapshot icon, for a disk whose snapshot was deleted', () => {
    const wrapper = mountCard([disk('disk-1', 'System')])

    expect(wrapper.findComponent(UiLink).exists()).toBe(false)
    expect(wrapper.getComponent(VtsIcon).props('name')).toBe('object:vdi-snapshot')
    expect(findTableRows(wrapper)[0][0]).toBe('System')
  })
})
