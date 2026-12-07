import { noSuchObject } from 'xo-common/api-errors.js'
import type { XoBackupRepository, XoConfigBackupArchive } from '@vates/types'

import type { RestApi } from '../rest-api/rest-api.mjs'

/**
 * An XO config archive id is `<backup repository id>/xo-config-backups/<schedule id>/<timestamp>`.
 *
 * Any other shape is refused, in particular the id of a pool metadata archive
 * (`<backup repository id>/xo-pool-metadata-backups/…`), which the underlying restore would otherwise
 * happily apply to a pool.
 *
 * @returns the backup repository id, or `undefined` if this is not an XO config archive id
 */
export function parseXoConfigBackupArchiveId(id: string): XoBackupRepository['id'] | undefined {
  const segments = id.split('/')
  if (
    segments.length !== 4 ||
    segments[1] !== 'xo-config-backups' ||
    segments.some(segment => segment === '' || segment === '.' || segment === '..')
  ) {
    return undefined
  }

  return segments[0] as XoBackupRepository['id']
}

export class XoConfigBackupArchiveService {
  #restApi: RestApi

  constructor(restApi: RestApi) {
    this.#restApi = restApi
  }

  async getXoConfigBackupArchives(): Promise<XoConfigBackupArchive[]> {
    const xoApp = this.#restApi.xoApp
    const backupRepositories = await xoApp.getAllRemotes()
    const { xo } = await xoApp.listMetadataBackups(backupRepositories.map(backupRepository => backupRepository.id))

    return Object.values(xo).flat()
  }

  async getXoConfigBackupArchive(id: XoConfigBackupArchive['id']): Promise<XoConfigBackupArchive> {
    const backupRepositoryId = parseXoConfigBackupArchiveId(id)
    if (backupRepositoryId === undefined) {
      throw noSuchObject(id, 'xo-config-backup-archive')
    }

    const { xo } = await this.#restApi.xoApp.listMetadataBackups([backupRepositoryId])
    const archive = xo[backupRepositoryId]?.find(archive => archive.id === id)
    if (archive === undefined) {
      throw noSuchObject(id, 'xo-config-backup-archive')
    }

    return archive
  }

  async restoreXoConfig(id: XoConfigBackupArchive['id']): Promise<void> {
    // restoreMetadataBackup() also restores pool metadata: never call it with an id that has not been
    // checked to be an existing XO config archive
    await this.getXoConfigBackupArchive(id)

    await this.#restApi.xoApp.restoreMetadataBackup({ id })
  }
}
