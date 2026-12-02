import {
  type BackupJobCompression,
  type BackupJobKeyBackup,
  type BackupJobSnapshotMode,
  type BackupJobSnapshotSync,
  type BackupJobTransferFormData,
  useBackupJobTransferForm,
} from '@/modules/backup-job/form/use-backup-job-transfer-form.ts'
import { createBackupJobTransferFormData } from '@/test/backup-job-form-data.ts'
import { createVm } from '@/test/create-vm.ts'
import { itIsInvalid, itIsValid, itLabels } from '@/test/form-cases.ts'
import { t } from '@/test/i18n.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mountFormComposable } from '@/test/mount-composable.ts'
import { dangerMessage } from '@core-test/field-messages.ts'
import { ref } from 'vue'

mockXoVmCollection()

beforeEach(() => {
  vmCollectionMock.vms.value = [createVm({ tags: ['prod', 'web'] }), createVm({ tags: ['prod'] })]
})

function mountTransferForm(
  formData: Partial<BackupJobTransferFormData> = {},
  { isIncremental = true, isMirror = false } = {}
) {
  return mountFormComposable(
    data => useBackupJobTransferForm(data, ref(isIncremental), ref(isMirror)),
    createBackupJobTransferFormData(formData)
  )
}

describe('validate', () => {
  itIsValid([
    { name: 'accepts the default transfer settings', mountForm: () => mountTransferForm() },
    {
      name: 'ignores the NBD concurrency of a full backup',
      mountForm: () => mountTransferForm({ nbdConcurrency: undefined }, { isIncremental: false }),
    },
    {
      name: 'accepts a dynamic key backup on a day of the week',
      mountForm: () => mountTransferForm({ keyBackup: 'dynamic', keyBackupWeekDays: [1], keyBackupHours: [2] }),
    },
    {
      name: 'ignores the key backup days of a mirror backup',
      mountForm: () => mountTransferForm({ keyBackup: 'dynamic' }, { isMirror: true }),
    },
    {
      name: 'ignores the snapshot retention of an offline backup',
      mountForm: () => mountTransferForm({ offlineBackup: true, snapshotRetention: undefined }),
    },
    {
      name: 'accepts an ephemeral snapshot for an incremental backup using NBD',
      mountForm: () => mountTransferForm({ snapshotRetention: 0 }),
    },
    {
      name: 'accepts an ephemeral snapshot for a full backup',
      mountForm: () => mountTransferForm({ snapshotRetention: 0, preferNbd: false }, { isIncremental: false }),
    },
  ])

  itIsInvalid([
    {
      name: 'requires the VM read concurrency',
      mountForm: () => mountTransferForm({ concurrency: undefined }),
      errors: { concurrency: dangerMessage(t('vm-read-concurrency-mandatory')) },
    },
    {
      name: 'requires a NBD concurrency of at least 1 for an incremental backup using NBD',
      mountForm: () => mountTransferForm({ nbdConcurrency: 0 }),
      errors: { nbdConcurrency: dangerMessage(t('must-be-at-least-n', { n: 1 })) },
    },
    {
      name: 'requires an hour and a day for a dynamic key backup',
      mountForm: () => mountTransferForm({ keyBackup: 'dynamic' }),
      errors: {
        keyBackupMonthDays: dangerMessage(t('select-at-least-one-day')),
        keyBackupHours: dangerMessage(t('select-at-least-one-hour')),
      },
    },
    {
      name: 'requires a tag to synchronise the snapshots of tagged VMs',
      mountForm: () => mountTransferForm({ snapshotSync: 'smart' }),
      errors: { snapshotSyncTag: dangerMessage(t('tag-mandatory')) },
    },
    {
      name: 'requires the minimum snapshots to retain',
      mountForm: () => mountTransferForm({ snapshotRetention: undefined }),
      errors: { snapshotRetention: dangerMessage(t('minimum-snapshots-to-retain-mandatory')) },
    },
    {
      name: 'rejects an ephemeral snapshot for an incremental backup without NBD',
      mountForm: () => mountTransferForm({ snapshotRetention: 0, preferNbd: false }),
      errors: { snapshotRetention: dangerMessage(t('ephemeral-snapshot-requires-nbd')) },
    },
  ])
})

describe('getCompressionLabel', () => {
  itLabels(mountTransferForm, (form, compression: BackupJobCompression) => form.getCompressionLabel(compression), [
    ['', t('none')],
    ['native', t('gzip')],
    ['zstd', t('zstd')],
  ])
})

describe('getKeyBackupLabel', () => {
  itLabels(mountTransferForm, (form, keyBackup: BackupJobKeyBackup) => form.getKeyBackupLabel(keyBackup), [
    ['never', t('never')],
    ['dynamic', t('dynamic-selection')],
    ['always', t('always')],
  ])
})

describe('getSnapshotModeLabel', () => {
  itLabels(mountTransferForm, (form, snapshotMode: BackupJobSnapshotMode) => form.getSnapshotModeLabel(snapshotMode), [
    ['default', t('default')],
    ['with-memory', t('with-memory')],
    ['offline', t('offline')],
  ])
})

describe('getSnapshotSyncLabel', () => {
  itLabels(mountTransferForm, (form, snapshotSync: BackupJobSnapshotSync) => form.getSnapshotSyncLabel(snapshotSync), [
    ['none', t('none')],
    ['all', t('all-objects-vms')],
    ['smart', t('dynamic-selection')],
  ])
})
