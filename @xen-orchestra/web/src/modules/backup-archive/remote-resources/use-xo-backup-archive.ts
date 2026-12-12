import { BASE_URL } from '@/shared/utils/fetch.util.ts'
import { defineRemoteResource } from '@core/packages/remote-resource/define-remote-resource.ts'
import type { AnyXoBackupArchive } from '@vates/types'

export const useXoBackupArchive = defineRemoteResource({
  url: (backupArchiveId: string) => `${BASE_URL}/backup-archives/${encodeURIComponent(backupArchiveId)}`,
  pollingIntervalMs: false,
  initialData: () => undefined as AnyXoBackupArchive | undefined,
  state: (backupArchive, context) => ({
    backupArchive,
    isBackupArchiveReady: context.isReady,
    hasBackupArchiveError: context.hasError,
  }),
})
