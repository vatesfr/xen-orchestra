import { noSuchObject } from 'xo-common/api-errors.js'
import type { XoBackupRepository, XoPool, XoPoolBackupArchive } from '@vates/types'

import type { RestApi } from '../rest-api/rest-api.mjs'

/**
 * A pool metadata archive id is
 * `<backup repository id>/xo-pool-metadata-backups/<schedule id>/<pool UUID>/<timestamp>`.
 *
 * Any other shape is refused, in particular the id of an XO config archive
 * (`<backup repository id>/xo-config-backups/…`), which the underlying restore would otherwise
 * happily import into this Xen Orchestra.
 *
 * @returns `undefined` if this is not a pool metadata archive id
 */
export function parsePoolMetadataBackupArchiveId(
  id: string
): { backupRepositoryId: XoBackupRepository['id']; poolUuid: XoPool['uuid'] } | undefined {
  const segments = id.split('/')
  if (
    segments.length !== 5 ||
    segments[1] !== 'xo-pool-metadata-backups' ||
    segments.some(segment => segment === '' || segment === '.' || segment === '..')
  ) {
    return undefined
  }

  return { backupRepositoryId: segments[0] as XoBackupRepository['id'], poolUuid: segments[3] as XoPool['uuid'] }
}

export class PoolMetadataBackupArchiveService {
  #restApi: RestApi

  constructor(restApi: RestApi) {
    this.#restApi = restApi
  }

  async getPoolMetadataBackupArchives(): Promise<XoPoolBackupArchive[]> {
    const xoApp = this.#restApi.xoApp
    // a disabled backup repository cannot be listed: asking for it would only log a warning
    const backupRepositories = (await xoApp.getAllRemotes()).filter(backupRepository => backupRepository.enabled)
    const { pool } = await xoApp.listMetadataBackups(backupRepositories.map(backupRepository => backupRepository.id))

    return Object.values(pool).flatMap(archivesByPool => Object.values(archivesByPool).flat())
  }

  async getPoolMetadataBackupArchive(id: XoPoolBackupArchive['id']): Promise<XoPoolBackupArchive> {
    const parsedId = parsePoolMetadataBackupArchiveId(id)
    if (parsedId === undefined) {
      throw noSuchObject(id, 'pool-metadata-backup-archive')
    }

    // no lookup by a key taken from the id: it would read inherited properties (`constructor`, `__proto__`…)
    const { pool } = await this.#restApi.xoApp.listMetadataBackups([parsedId.backupRepositoryId])
    const archive = Object.values(pool)
      .flatMap(archivesByPool => Object.values(archivesByPool).flat())
      .find(archive => archive.id === id)
    if (archive === undefined) {
      throw noSuchObject(id, 'pool-metadata-backup-archive')
    }

    return archive
  }

  /**
   * @param poolId - the pool to restore the metadata on, by default the pool of the archive
   */
  async restorePoolMetadata(id: XoPoolBackupArchive['id'], poolId?: XoPool['id']): Promise<void> {
    // restoreMetadataBackup() also imports XO configs: never call it with an id that has not been
    // checked to be an existing pool metadata archive
    const archive = await this.getPoolMetadataBackupArchive(id)

    const poolUuid = poolId !== undefined ? this.#restApi.getObject<XoPool>(poolId, 'pool').uuid : archive.pool.uuid

    await this.#restApi.xoApp.restoreMetadataBackup({ id, poolUuid })
  }
}
