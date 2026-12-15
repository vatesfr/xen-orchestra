import { useWatchCollection } from '@/shared/composables/watch-collection.composable.ts'
import { useXoCollectionState } from '@/shared/composables/xo-collection-state/use-xo-collection-state.ts'
import { BASE_URL } from '@/shared/utils/fetch.util.ts'
import { defineRemoteResource } from '@core/packages/remote-resource/define-remote-resource.ts'
import type { XoBackupRepository, XoPoolBackupArchive } from '@vates/types'
import { toValue } from 'vue'

export type FrontXoPoolBackupArchive = Pick<XoPoolBackupArchive, (typeof poolBackupArchiveFields)[number]>

const poolBackupArchiveFields = [
  'id',
  'type',
  'timestamp',
  'jobId',
  'jobName',
  'pool',
  'backupRepository',
] as const satisfies readonly (keyof XoPoolBackupArchive)[]

export const useXoPoolBackupArchiveCollection = defineRemoteResource({
  url: (backupRepositoriesIds: XoBackupRepository['id'][]) => {
    const queryParamBackupRepositoriesIds = backupRepositoriesIds
      .map(backupRepositoryId => `backup-repository=${backupRepositoryId}`)
      .join('&')

    return `${BASE_URL}/backup-archives?type=xo-pool-metadata-backup&fields=${poolBackupArchiveFields.join(',')}&ndjson=true&${queryParamBackupRepositoriesIds}`
  },
  stream: true,
  initWatchCollection: () =>
    useWatchCollection<FrontXoPoolBackupArchive>({
      collectionId: 'poolBackupArchive',
      resource: 'backup-archive',
      fields: poolBackupArchiveFields,
      predicate(obj, context) {
        if (context === undefined || context.args === undefined || Array.isArray(obj)) {
          return true
        }

        const [ids] = context.args
        const backupRepositoriesIds = toValue(ids)

        return obj.type === 'xo-pool-metadata-backup' && backupRepositoriesIds.includes(obj.backupRepository)
      },
    }),
  initialData: () => [] as FrontXoPoolBackupArchive[],
  state: (rawBackupArchives, context) => ({
    ...useXoCollectionState(rawBackupArchives, {
      context,
      baseName: 'backupArchive',
    }),
    reloadPoolBackupArchives: context.forceReload,
  }),
})
