import { useNewBackupRepositoryForm } from '@/modules/backup-repository/form/new/use-new-backup-repository-form.ts'
import type { BackupRepositoryGeneralFormData } from '@/modules/backup-repository/form/use-backup-repository-general-form.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { flushPromises } from '@vue/test-utils'
import type { BackupRepositoryType } from 'xo-remote-parser'

type NewForm = ReturnType<typeof useNewBackupRepositoryForm>

type DetailsForms = NewForm['details']

export type BackupRepositoryDetailsFormData = {
  [TKey in keyof DetailsForms]?: Partial<DetailsForms[TKey]['formData']>
}

// The required details of each repository type, each secret distinct so that a test can check it is never shown
export const VALID_BACKUP_REPOSITORY_DETAILS = {
  file: { path: '/var/lib/xoa/backups' },
  nfs: { host: '192.168.1.10', path: '/exports/backups' },
  smb: { pathOnShare: 'nas\\backups', username: 'admin', password: 'smb-password' },
  s3: {
    endpoint: 's3.us-east-2.amazonaws.com',
    region: 'us-east-2',
    accessKeyId: 'access-key',
    secret: 's3-secret',
    bucket: 'backups',
  },
  azure: {
    hostName: 'account.blob.core.windows.net',
    accountName: 'account',
    key: 'azure-key',
    containerName: 'backups',
  },
} satisfies Required<BackupRepositoryDetailsFormData>

// The details of each repository type with every optional field filled, HTTPS on and unauthorized certificates allowed
export const COMPLETE_BACKUP_REPOSITORY_DETAILS = {
  file: VALID_BACKUP_REPOSITORY_DETAILS.file,
  nfs: { ...VALID_BACKUP_REPOSITORY_DETAILS.nfs, port: '2050', customOptions: 'vers=4' },
  smb: { ...VALID_BACKUP_REPOSITORY_DETAILS.smb, subfolder: 'xo', domain: 'CORP', customOptions: 'vers=3.0' },
  s3: { ...VALID_BACKUP_REPOSITORY_DETAILS.s3, useHttps: true, allowUnauthorized: true, pathInBucket: 'xo' },
  azure: { ...VALID_BACKUP_REPOSITORY_DETAILS.azure, useHttps: true, pathInContainer: 'xo' },
} satisfies Required<BackupRepositoryDetailsFormData>

// Fills the details form of each type given in `details`
export function fillBackupRepositoryDetails(form: { details: DetailsForms }, details: BackupRepositoryDetailsFormData) {
  for (const type of Object.keys(details) as (keyof DetailsForms)[]) {
    Object.assign(form.details[type].formData, details[type])
  }
}

export function mountNewBackupRepositoryForm() {
  return mountComposableWithI18n(() => useNewBackupRepositoryForm())
}

// Selects `type` in a repository general form, then lets the form react to it
export async function selectBackupRepositoryType(
  generalForm: { formData: Pick<BackupRepositoryGeneralFormData, 'type'> },
  type: BackupRepositoryGeneralFormData['type']
) {
  generalForm.formData.type = type
  await flushPromises()
}

// Fills a repository general form: selects its `type` first, as a user would, then types in the other fields
export async function fillBackupRepositoryGeneralForm(
  generalForm: { formData: BackupRepositoryGeneralFormData },
  { type, ...formData }: Partial<BackupRepositoryGeneralFormData>
) {
  await selectBackupRepositoryType(generalForm, type)
  Object.assign(generalForm.formData, formData)
  await flushPromises()
}

// Fills the new repository form: selects `type`, names it `My repository`, then applies `general` and `details` on top
export async function fillNewBackupRepositoryForm(
  form: Pick<NewForm, 'general' | 'details'>,
  {
    type = 'nfs',
    general = {},
    details = {},
  }: {
    type?: BackupRepositoryType
    general?: Partial<NewForm['general']['formData']>
    details?: BackupRepositoryDetailsFormData
  } = {}
) {
  await fillBackupRepositoryGeneralForm(form.general, { type, name: 'My repository', ...general })
  fillBackupRepositoryDetails(form, details)
  await flushPromises()
}
