import { useWatchCollection } from '@/shared/composables/watch-collection.composable.ts'
import { useXoCollectionState } from '@/shared/composables/xo-collection-state/use-xo-collection-state.ts'
import { BASE_URL } from '@/shared/utils/fetch.util.ts'
import { defineRemoteResource } from '@core/packages/remote-resource/define-remote-resource.ts'
import type { XoBackupRepository, XoConfigBackupArchive } from '@vates/types'
import { toValue } from 'vue'

export type FrontXoConfigBackupArchive = Pick<XoConfigBackupArchive, (typeof configBackupArchiveFields)[number]>

const configBackupArchiveFields = [
  'id',
  'type',
  'timestamp',
  'jobId',
  'jobName',
  'backupRepository',
] as const satisfies readonly (keyof XoConfigBackupArchive)[]

export const useXoConfigBackupArchiveCollection = defineRemoteResource({
  url: (backupRepositoriesIds: XoBackupRepository['id'][]) => {
    const queryParamBackupRepositoriesIds = backupRepositoriesIds
      .map(backupRepositoryId => `backup-repository=${backupRepositoryId}`)
      .join('&')

    return `${BASE_URL}/backup-archives?type=xo-config-backup&fields=${configBackupArchiveFields.join(',')}&ndjson=true&${queryParamBackupRepositoriesIds}`
  },
  stream: true,
  initWatchCollection: () =>
    useWatchCollection<FrontXoConfigBackupArchive>({
      collectionId: 'configBackupArchive',
      resource: 'backup-archive',
      fields: configBackupArchiveFields,
      predicate(obj, context) {
        if (context === undefined || context.args === undefined || Array.isArray(obj)) {
          return true
        }

        const [ids] = context.args
        const backupRepositoriesIds = toValue(ids)

        return obj.type === 'xo-config-backup' && backupRepositoriesIds.includes(obj.backupRepository)
      },
    }),
  initialData: () => [] as FrontXoConfigBackupArchive[],
  state: (rawBackupArchives, context) => ({
    ...useXoCollectionState(rawBackupArchives, {
      context,
      baseName: 'backupArchive',
    }),
    reloadConfigBackupArchives: context.forceReload,
  }),
})
