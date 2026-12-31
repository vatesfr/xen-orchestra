import {
  type FrontXoSr,
  srFields,
  useXoSrCollection,
} from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { isWritableSrOfPool } from '@/modules/storage-repository/utils/xo-sr.util.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import type { FrontXoVdi } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'

export function useVdiMigrationSrs() {
  const { srs } = useXoSrCollection()

  const { cannot } = useCurrentUserPrivileges()

  function getMigrationSrs(vdi: FrontXoVdi) {
    return srs.value.filter(sr => sr.id !== vdi.$SR && isWritableSrOfPool(sr, vdi.$pool))
  }

  function isMigrationSrRestricted(sr: FrontXoSr) {
    return cannot({ resource: 'sr', action: 'migrate-receive', objects: sr, knownFields: srFields })
  }

  function areMigrationSrsRestricted(vdi: FrontXoVdi) {
    const migrationSrs = getMigrationSrs(vdi)

    return migrationSrs.length > 0 && migrationSrs.every(sr => isMigrationSrRestricted(sr))
  }

  return { getMigrationSrs, isMigrationSrRestricted, areMigrationSrsRestricted }
}
