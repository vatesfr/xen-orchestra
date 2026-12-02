import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { defineCollectionMock } from '@/test/define-collection-mock.ts'

export const { state: backupJobCollectionMock, mock: mockXoBackupJobCollection } = defineCollectionMock(
  () => import('@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'),
  'useXoBackupJobCollection',
  { singular: 'BackupJob', plural: 'BackupJobs', state: () => ({ backupJobs: [] as FrontAnyXoBackupJob[] }) }
)
