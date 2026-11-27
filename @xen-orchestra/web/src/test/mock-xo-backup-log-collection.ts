import type { FrontXoBackupLog } from '@/modules/backup-log/remote-resources/use-xo-backup-log-collection.ts'
import { defineCollectionMock } from '@/test/define-collection-mock.ts'
import { computedGroupBy } from '@/test/group-by.ts'
import { computed } from 'vue'

const backupLogCollection = defineCollectionMock(
  () => import('@/modules/backup-log/remote-resources/use-xo-backup-log-collection.ts'),
  'useXoBackupLogCollection',
  {
    singular: 'BackupLog',
    plural: 'BackupLogs',
    state: () => ({ backupLogs: [] as FrontXoBackupLog[], areBackupLogsReady: true }),
    // As in the real collection, the latest backup logs come first
    records: ({ backupLogs }) => computed(() => [...backupLogs.value].sort((log1, log2) => log2.start - log1.start)),
    extra: (_state, sortedBackupLogs) => {
      const backupLogsByJobId = computedGroupBy(sortedBackupLogs, backupLog => backupLog.jobId)

      return {
        backupLogsByJobId,
        getLastNBackupLogsByJobId: (jobId: FrontXoBackupLog['jobId'], limit = 3) =>
          backupLogsByJobId.value.get(jobId)?.slice(0, limit) ?? [],
      }
    },
  }
)

// Shared state of the mocked backup log collection: a test sets the backup logs it needs
export const backupLogCollectionMock = backupLogCollection.state

// Replaces the module in every test of the file: call it at the top level of the test file
export const mockXoBackupLogCollection = backupLogCollection.mock
