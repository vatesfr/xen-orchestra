import BackupJobConfigurationGeneralInfoCard from '@/modules/backup-job/components/configuration/BackupJobConfigurationGeneralInfoCard.vue'
import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { createMetadataBackupJob, createMirrorBackupJob, createVmBackupJob } from '@/test/create-backup-job.ts'
import { findLabelledValues } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoScheduleCollection, scheduleCollectionMock } from '@/test/mock-xo-schedule-collection.ts'
import { seedBackupJobWithSchedules } from '@/test/seed-backup-job-schedules.ts'
import { mount } from '@vue/test-utils'

mockXoScheduleCollection()

beforeEach(() => {
  scheduleCollectionMock.reset()
})

function mountCard(backupJob: FrontAnyXoBackupJob) {
  return mount(BackupJobConfigurationGeneralInfoCard, {
    props: { backupJob },
    global: createGlobalTestConfig(),
  })
}

it('shows the name, the id, the status, the health check, the types and the mode of a VM backup job', () => {
  const wrapper = mountCard(
    createVmBackupJob({ id: 'backup-job-1' as FrontAnyXoBackupJob['id'], name: 'Nightly backup', mode: 'delta' })
  )

  expect(findLabelledValues(wrapper)).toEqual({
    [t('name')]: 'Nightly backup',
    [t('id')]: 'backup-job-1',
    [t('status')]: t('disabled'),
    [t('health-check')]: t('disabled'),
    [t('type')]: t('backup:vms-backup'),
    [t('mode')]: t('incremental'),
  })
})

it('shows a backup job with an enabled schedule as enabled', () => {
  expect(findLabelledValues(mountCard(seedBackupJobWithSchedules('backup-job-1')))[t('status')]).toBe(t('enabled'))
})

it('shows no health check for a metadata backup job', () => {
  expect(findLabelledValues(mountCard(createMetadataBackupJob()))).not.toHaveProperty(t('health-check'))
})

it('names a backup job without name as untitled', () => {
  expect(findLabelledValues(mountCard(createVmBackupJob({ name: undefined })))[t('name')]).toBe(t('untitled'))
})

it('lists each type of the backup job', () => {
  const wrapper = mountCard(createMetadataBackupJob())

  expect(wrapper.findAll('.values span').map(type => type.text())).toEqual([
    t('backup:pool-metadata'),
    t('backup:xo-config'),
  ])
})

it('leaves the mode empty for a metadata backup job', () => {
  expect(findLabelledValues(mountCard(createMetadataBackupJob()))[t('mode')]).toBe('')
})

it('shows the full mode of a full backup job', () => {
  expect(findLabelledValues(mountCard(createMirrorBackupJob({ mode: 'full' })))[t('mode')]).toBe(t('full'))
})
