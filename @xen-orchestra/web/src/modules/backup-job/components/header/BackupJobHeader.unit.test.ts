import BackupJobHeaderActions from '@/modules/backup-job/components/actions/BackupJobHeaderActions.vue'
import BackupJobHeader from '@/modules/backup-job/components/header/BackupJobHeader.vue'
import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { createMetadataBackupJob, createMirrorBackupJob, createVmBackupJob } from '@/test/create-backup-job.ts'
import { findBreadcrumbItems, findBreadcrumbLink, findHeadBarLabel, getHeadBarIcon } from '@/test/find-header.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import UiTabItem from '@core/components/ui/tab-item/UiTabItem.vue'
import { mount } from '@vue/test-utils'

function mountHeader(backupJob: FrontAnyXoBackupJob = createVmBackupJob()) {
  return mount(BackupJobHeader, {
    props: { backupJob },
    global: createGlobalTestConfig({ stubs: { BackupJobHeaderActions: true } }),
  })
}

function findTabs(wrapper: ReturnType<typeof mountHeader>) {
  return wrapper.findAllComponents(UiTabItem).map(tab => [tab.text(), tab.attributes('href')])
}

it('shows the name of the backup job in the head bar, with the backup job icon', () => {
  const wrapper = mountHeader(createVmBackupJob({ name: 'Nightly backup' }))

  expect(findHeadBarLabel(wrapper)).toBe('Nightly backup')
  expect(getHeadBarIcon(wrapper).props('name')).toBe('object:backup-job')
})

it('offers the actions of the backup job in the head bar', () => {
  const backupJob = createVmBackupJob()

  expect(mountHeader(backupJob).getComponent(BackupJobHeaderActions).props('backupJob')).toEqual(backupJob)
})

it('names a backup job without name as untitled', () => {
  expect(findHeadBarLabel(mountHeader(createVmBackupJob({ name: undefined })))).toBe(t('untitled'))
})

it('lists backup and replication, the jobs then the backup job in the breadcrumb', () => {
  const wrapper = mountHeader(createVmBackupJob({ name: 'Nightly backup' }))

  expect(findBreadcrumbItems(wrapper).map(item => item.text())).toEqual([
    t('backup-and-replication'),
    t('jobs'),
    'Nightly backup',
  ])
  expect(findBreadcrumbLink(wrapper)).toBe('/admin/backup-and-replication/jobs')
})

it('offers the logs, the configuration, the backed up VMs and the backup targets of a VM backup job', () => {
  expect(findTabs(mountHeader(createVmBackupJob({ id: 'backup-job-1' as FrontAnyXoBackupJob['id'] })))).toEqual([
    [t('logs'), '/admin/backup-job/backup-job-1/logs'],
    [t('configuration'), '/admin/backup-job/backup-job-1/configuration'],
    [t('backed-up-vms'), '/admin/backup-job/backup-job-1/backed-up-vms'],
    [t('backup-targets'), '/admin/backup-job/backup-job-1/backup-targets'],
  ])
})

it('does not offer the backed up VMs for a metadata backup job nor a mirror backup job', () => {
  const expectedTabs = [t('logs'), t('configuration'), t('backup-targets')]

  expect(findTabs(mountHeader(createMetadataBackupJob())).map(([label]) => label)).toEqual(expectedTabs)
  expect(findTabs(mountHeader(createMirrorBackupJob())).map(([label]) => label)).toEqual(expectedTabs)
})
