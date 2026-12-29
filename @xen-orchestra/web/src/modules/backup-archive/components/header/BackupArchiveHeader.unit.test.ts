import BackupArchiveHeader from '@/modules/backup-archive/components/header/BackupArchiveHeader.vue'
import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createConfigBackupArchive } from '@/test/create-config-backup-archive.ts'
import { createPoolBackupArchive } from '@/test/create-pool-backup-archive.ts'
import { createPool } from '@/test/create-pool.ts'
import { createVmBackupArchive } from '@/test/create-vm-backup-archive.ts'
import { createVm } from '@/test/create-vm.ts'
import { findBreadcrumbItems, findHeadBarLabel, getHeadBarIcon } from '@/test/find-header.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import UiTabItem from '@core/components/ui/tab-item/UiTabItem.vue'
import { formatDateTime } from '@core/utils/time.util.ts'
import { findLinks } from '@core-test/find-links.ts'
import { mount } from '@vue/test-utils'

mockXoVmCollection()

mockXoCollections('pool')

beforeEach(() => {
  vmCollectionMock.reset()
  xoCollectionsMock.reset()
})

function mountHeader(backupArchive: FrontXoBackupArchive) {
  return mount(BackupArchiveHeader, {
    props: { backupArchive },
    global: createGlobalTestConfig(),
  })
}

function findTabs(wrapper: ReturnType<typeof mountHeader>) {
  return wrapper.findAllComponents(UiTabItem).map(tab => [tab.text(), tab.attributes('href')])
}

it.each([
  ['VM', createVmBackupArchive(), 'Archived VM'],
  ['pool metadata', createPoolBackupArchive(), 'Archived pool'],
  ['XO config', createConfigBackupArchive(), t('backup:xo-config')],
])('names a %s archive after what it backed up and its date, with the archive icon', (_, backupArchive, name) => {
  const wrapper = mountHeader(backupArchive)

  expect(findHeadBarLabel(wrapper)).toBe(`${name} ${formatDateTime(backupArchive.timestamp)}`)
  expect(getHeadBarIcon(wrapper).props('name')).toBe('object:backup-archive-item')
})

it('names a VM archive after the current name of its VM', () => {
  vmCollectionMock.vms.value = [createVm({ id: 'vm-1' as FrontXoVm['id'], name_label: 'Current VM' })]
  const backupArchive = createVmBackupArchive()

  expect(findHeadBarLabel(mountHeader(backupArchive))).toBe(`Current VM ${formatDateTime(backupArchive.timestamp)}`)
})

it('names a pool metadata archive after the current name of its pool', () => {
  xoCollectionsMock.pools.value = [createPool({ id: 'pool-789' as FrontXoPool['id'], name_label: 'Current pool' })]
  const backupArchive = createPoolBackupArchive()

  expect(findHeadBarLabel(mountHeader(backupArchive))).toBe(`Current pool ${formatDateTime(backupArchive.timestamp)}`)
})

it.each([
  ['VM', createVmBackupArchive(), '/admin/backup-and-replication/archives/vms'],
  ['XO config', createConfigBackupArchive(), '/admin/backup-and-replication/archives/xo-config'],
  ['pool metadata', createPoolBackupArchive(), '/admin/backup-and-replication/archives/pool-metadata'],
])('leads back to the jobs, then to the %s archives, in the breadcrumb', (_, backupArchive, archivesHref) => {
  const wrapper = mountHeader(backupArchive)

  expect(findBreadcrumbItems(wrapper).map(item => item.text())).toEqual([
    t('backup-and-replication'),
    t('archives'),
    findHeadBarLabel(wrapper),
  ])
  expect(findLinks(wrapper.get('.ui-breadcrumb'))).toEqual([
    [t('backup-and-replication'), '/admin/backup-and-replication/jobs'],
    [t('archives'), archivesHref],
  ])
})

it('offers the general information and the VDIs of a VM archive', () => {
  expect(findTabs(mountHeader(createVmBackupArchive()))).toEqual([
    [t('general'), '/admin/backup-archive/vm-backup-archive-123/general'],
    [t('vdi-snapshots'), '/admin/backup-archive/vm-backup-archive-123/vdis'],
  ])
})

it.each([
  ['XO config', createConfigBackupArchive()],
  ['pool metadata', createPoolBackupArchive()],
])('offers only the general information of a %s archive', (_, backupArchive) => {
  expect(findTabs(mountHeader(backupArchive)).map(([label]) => label)).toEqual([t('general')])
})
