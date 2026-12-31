import BackupJobConfigurationSettingsCard from '@/modules/backup-job/components/configuration/BackupJobConfigurationSettingsCard.vue'
import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { createMetadataBackupJob, createMirrorBackupJob, createVmBackupJob } from '@/test/create-backup-job.ts'
import { createProxy } from '@/test/create-proxy.ts'
import { findLabelledValues, findRowLabels } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { proxyCollectionMock, mockXoProxyCollection } from '@/test/mock-xo-proxy-collection.ts'
import type { XoSchedule } from '@vates/types'
import { mount } from '@vue/test-utils'

mockXoProxyCollection()

beforeEach(() => {
  proxyCollectionMock.reset()
})

function mountCard(backupJob: FrontAnyXoBackupJob) {
  return mount(BackupJobConfigurationSettingsCard, {
    props: { backupJob },
    global: createGlobalTestConfig(),
  })
}

describe('rows', () => {
  it('shows every setting of a full VM backup job without rolling snapshot', () => {
    expect(findRowLabels(mountCard(createVmBackupJob({ mode: 'full' })))).toEqual([
      t('proxy'),
      t('snapshot-mode'),
      t('vm-backup-failure-number-of-retries'),
      t('timeout'),
      t('speed-limit'),
      t('report-when'),
      t('report-recipients'),
      t('concurrency'),
      t('compression'),
      t('offline-backup'),
      t('shorter-backup-reports'),
      t('merge-backups-synchronously'),
    ])
  })

  it('hides the compression of a delta VM backup job', () => {
    expect(findRowLabels(mountCard(createVmBackupJob({ mode: 'delta' })))).not.toContain(t('compression'))
  })

  it('hides the offline backup of a VM backup job keeping snapshots', () => {
    const backupJob = createVmBackupJob({
      settings: { '': {}, ['schedule-1' as XoSchedule['id']]: { snapshotRetention: 1 } },
    })

    expect(findRowLabels(mountCard(backupJob))).not.toContain(t('offline-backup'))
  })

  it('only shows the settings of a mirror backup job', () => {
    expect(findRowLabels(mountCard(createMirrorBackupJob()))).toEqual([
      t('proxy'),
      t('vm-backup-failure-number-of-retries'),
      t('timeout'),
      t('speed-limit'),
      t('report-when'),
      t('report-recipients'),
      t('concurrency'),
      t('shorter-backup-reports'),
      t('merge-backups-synchronously'),
    ])
  })

  it('only shows the settings of a metadata backup job', () => {
    expect(findRowLabels(mountCard(createMetadataBackupJob()))).toEqual([
      t('proxy'),
      t('report-when'),
      t('report-recipients'),
      t('shorter-backup-reports'),
    ])
  })
})

describe('values', () => {
  it('shows the values of the settings', () => {
    proxyCollectionMock.proxies.value = [createProxy({ id: 'proxy-123' as FrontXoProxy['id'], name: 'Main proxy' })]

    const backupJob = createVmBackupJob({
      mode: 'full',
      compression: 'zstd',
      proxy: 'proxy-123' as FrontXoProxy['id'],
      settings: {
        '': {
          checkpointSnapshot: true,
          offlineSnapshot: false,
          nRetriesVmBackupFailures: 2,
          concurrency: 3,
          reportWhen: 'always',
          backupReportTpl: 'compactMjml',
          mergeBackupsSynchronously: true,
          offlineBackup: false,
        },
      },
    })

    expect(findLabelledValues(mountCard(backupJob))).toMatchObject({
      [t('proxy')]: 'Main proxy',
      [t('snapshot-mode')]: t('with-memory'),
      [t('vm-backup-failure-number-of-retries')]: '2',
      [t('report-when')]: t('report-when:always'),
      [t('concurrency')]: '3',
      [t('compression')]: t('zstd'),
      [t('offline-backup')]: t('disabled'),
      [t('shorter-backup-reports')]: t('enabled'),
      [t('merge-backups-synchronously')]: t('enabled'),
    })
  })

  it('lists each report recipient', () => {
    const backupJob = createVmBackupJob({ settings: { '': { reportRecipients: ['a@example.com', 'b@example.com'] } } })

    const wrapper = mountCard(backupJob)

    expect(wrapper.findAll('.values span').map(recipient => recipient.text())).toEqual([
      'a@example.com',
      'b@example.com',
    ])
  })

  it('leaves empty the settings that are not set', () => {
    expect(findLabelledValues(mountCard(createVmBackupJob({ mode: 'full' })))).toMatchObject({
      [t('proxy')]: '',
      [t('vm-backup-failure-number-of-retries')]: '',
      [t('timeout')]: '',
      [t('speed-limit')]: '',
      [t('report-when')]: t('report-when:always'),
      [t('report-recipients')]: '',
      [t('concurrency')]: '',
      [t('compression')]: t('disabled'),
    })
  })
})
