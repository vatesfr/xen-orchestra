import type { useNewBackupRepositoryForm } from '@/modules/backup-repository/form/new/use-new-backup-repository-form.ts'

type DetailsForms = ReturnType<typeof useNewBackupRepositoryForm>['details']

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
