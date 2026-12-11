import BackupArchiveVdiSnapshotsTable from '@/modules/backup-archive/components/vdi-snapshots/BackupArchiveVdiSnapshotsTable.vue'
import type { FrontXoVmBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'
import type {
  FrontXoVdiSnapshot,
  useXoVdiSnapshotCollection,
} from '@/modules/vdi/remote-resources/use-xo-vdi-snapshot-collection.ts'
import { createVdiSnapshot } from '@/test/create-vdi-snapshot.ts'
import { findTableColumnCells } from '@/test/find-table-cells.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import VtsStatus from '@core/components/status/VtsStatus.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { formatSizeRaw } from '@core/utils/size.util.ts'
import { mount } from '@vue/test-utils'

type BackupArchiveDisk = FrontXoVmBackupArchive['disks'][number]

const snapshotsById = new Map<string, FrontXoVdiSnapshot>()

mockModule(import('@/modules/vdi/remote-resources/use-xo-vdi-snapshot-collection.ts'), () => ({
  useXoVdiSnapshotCollection: (() => ({
    getVdiSnapshotById: (id: string) => snapshotsById.get(id),
  })) as unknown as typeof useXoVdiSnapshotCollection,
}))

beforeEach(() => {
  snapshotsById.clear()
})

function mountTable(disks: BackupArchiveDisk[], isFullBackup = false) {
  return mount(BackupArchiveVdiSnapshotsTable, {
    props: { disks, isFullBackup },
    global: createGlobalTestConfig(),
  })
}

const disk = (id: string, name: string, overrides: Partial<BackupArchiveDisk> = {}) =>
  ({ id, name, uuid: `${id}-uuid`, ...overrides }) as BackupArchiveDisk

it('shows the name, the size on disk and whether each disk is a delta', () => {
  const sizeOnDisk = formatSizeRaw(1_073_741_824, 2)

  const wrapper = mountTable([
    disk('disk-1', 'System', { sizeOnDisk: 1_073_741_824, isDifferencing: true }),
    disk('disk-2', '', { isDifferencing: false }),
  ])

  expect(findTableColumnCells(wrapper, t('name')).map(cell => cell.text())).toEqual(['System', t('unknown')])
  expect(findTableColumnCells(wrapper, t('size-on-disk'))[0].text()).toContain(`${sizeOnDisk.value}`)
  expect(findTableColumnCells(wrapper, t('size-on-disk'))[0].text()).toContain(sizeOnDisk.prefix)
  expect(wrapper.findAllComponents(VtsStatus).map(status => status.props('status'))).toEqual([true, false])
})

describe('name', () => {
  it('links a disk whose snapshot still exists to its page', () => {
    snapshotsById.set('disk-1-uuid', createVdiSnapshot({ id: 'disk-1-uuid' as FrontXoVdiSnapshot['id'] }))

    const link = findTableColumnCells(mountTable([disk('disk-1', 'System')]), t('name'))[0].getComponent(UiLink)

    expect(link.text()).toBe('System')
    expect(link.attributes('href')).toBe('/vdi/disk-1-uuid/general')
  })

  it('shows the name, without link, for a disk whose snapshot was deleted', () => {
    const nameCell = findTableColumnCells(mountTable([disk('disk-1', 'System')]), t('name'))[0]

    expect(nameCell.text()).toBe('System')
    expect(nameCell.find('a').exists()).toBe(false)
  })
})

describe('empty', () => {
  it('explains that a full backup does not keep VDI snapshots', () => {
    expect(mountTable([], true).text()).toContain(t('no-vdi-snapshot-in-full-backup'))
  })

  it('shows that there is no data for another archive without disk', () => {
    expect(mountTable([]).text()).toContain(t('no-data'))
  })
})
