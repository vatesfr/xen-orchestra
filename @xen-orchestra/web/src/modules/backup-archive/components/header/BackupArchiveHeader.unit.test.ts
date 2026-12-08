import BackupArchiveHeader from '@/modules/backup-archive/components/header/BackupArchiveHeader.vue'
import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import { createConfigBackupArchive } from '@/test/create-config-backup-archive.ts'
import { createPoolBackupArchive } from '@/test/create-pool-backup-archive.ts'
import { createVmBackupArchive } from '@/test/create-vm-backup-archive.ts'
import { findBreadcrumbItems, findHeadBarLabel, getHeadBarIcon } from '@/test/find-header.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import UiTabItem from '@core/components/ui/tab-item/UiTabItem.vue'
import { findLinks } from '@core-test/find-links.ts'
import { mount } from '@vue/test-utils'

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
  ['XO config', createConfigBackupArchive(), 'Archived job'],
])('names a %s archive after what it backed up, with the archive icon', (_, backupArchive, name) => {
  const wrapper = mountHeader(backupArchive)

  expect(findHeadBarLabel(wrapper)).toBe(name)
  expect(getHeadBarIcon(wrapper).props('name')).toBe('object:backup-archive')
})

it('names a XO config archive without job name after its job id', () => {
  expect(findHeadBarLabel(mountHeader(createConfigBackupArchive({ jobName: undefined })))).toBe('backup-job-456')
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
    [t('vdis'), '/admin/backup-archive/vm-backup-archive-123/vdis'],
  ])
})

it.each([
  ['XO config', createConfigBackupArchive()],
  ['pool metadata', createPoolBackupArchive()],
])('offers only the general information of a %s archive', (_, backupArchive) => {
  expect(findTabs(mountHeader(backupArchive)).map(([label]) => label)).toEqual([t('general')])
})
