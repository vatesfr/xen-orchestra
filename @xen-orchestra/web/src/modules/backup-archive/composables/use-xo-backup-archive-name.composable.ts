import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import { type FrontXoPool, useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { type FrontXoVm, useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { formatDateTime } from '@core/utils/time.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export function useXoBackupArchiveName(rawBackupArchive: MaybeRefOrGetter<FrontXoBackupArchive | undefined>) {
  const backupArchive = toComputed(rawBackupArchive)

  const { t } = useI18n()

  const { getVmById } = useXoVmCollection()

  const { getPoolById } = useXoPoolCollection()

  const objectName = computed(() => {
    switch (backupArchive.value?.type) {
      case 'xo-vm-backup':
        return (
          getVmById(backupArchive.value.vm.uuid as FrontXoVm['id'])?.name_label ?? backupArchive.value.vm.name_label
        )
      case 'xo-pool-metadata-backup':
        return (
          getPoolById(backupArchive.value.pool.uuid as FrontXoPool['id'])?.name_label ??
          backupArchive.value.pool.name_label
        )
      default:
        return t('backup:xo-config')
    }
  })

  return computed(() =>
    backupArchive.value === undefined ? '' : `${objectName.value} ${formatDateTime(backupArchive.value.timestamp)}`
  )
}
