import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { noSuchObject } from 'xo-common/api-errors.js'
import type { AnyXoBackupArchive } from '@vates/types'

import { BackupArchiveService } from './backup-archive.service.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'

const backupRepositoryId = '231264c3-af43-4ec0-a3be-394c5b1fdbfc'
const scheduleId = '8db1c2da-2635-436f-8f78-62079fea3aa6'
const poolUuid = 'b7569d99-30f8-178a-7d94-801de3e29b5b'
const vmUuid = '6ef7c09e-677b-1e6f-0546-7ab30413c61c'

const vmArchiveId = `${backupRepositoryId}/xo-vm-backups/${vmUuid}/20250801T080832Z.json` as AnyXoBackupArchive['id']
const otherVmArchiveId =
  `${backupRepositoryId}/xo-vm-backups/${vmUuid}/20250802T080832Z.json` as AnyXoBackupArchive['id']
const configArchiveId =
  `${backupRepositoryId}/xo-config-backups/${scheduleId}/20250801T080832Z` as AnyXoBackupArchive['id']
const poolArchiveId =
  `${backupRepositoryId}/xo-pool-metadata-backups/${scheduleId}/${poolUuid}/20250801T080832Z` as AnyXoBackupArchive['id']

function createService({ failingIds = [] }: { failingIds?: string[] } = {}) {
  const calls: unknown[][] = []
  const failIfAsked = (ids: string[]) => {
    const failingId = ids.find(id => failingIds.includes(id))
    if (failingId !== undefined) {
      throw new Error(`cannot delete ${failingId}`)
    }
  }

  const restApi = {
    xoApp: {
      deleteMetadataBackup: async (id: string) => {
        calls.push(['deleteMetadataBackup', id])
        failIfAsked([id])
      },
      deleteVmBackupsNg: async (ids: string[], immediate?: boolean) => {
        calls.push(['deleteVmBackupsNg', ids, immediate])
        failIfAsked(ids)
      },
      listMetadataBackups: async () => {
        calls.push(['listMetadataBackups'])
        return { xo: {}, pool: {} }
      },
      listVmBackupsNg: async () => {
        calls.push(['listVmBackupsNg'])
        return {}
      },
    },
  } as unknown as RestApi

  return { calls, service: new BackupArchiveService(restApi) }
}

describe('BackupArchiveService', () => {
  describe('deleteBackupArchives()', () => {
    it('deletes each archive with the method of its type, without listing them', async () => {
      const { calls, service } = createService()

      await service.deleteBackupArchives([vmArchiveId, configArchiveId, otherVmArchiveId, poolArchiveId], {
        immediate: true,
      })

      assert.deepEqual(
        calls.sort((a, b) => String(a).localeCompare(String(b))),
        [
          ['deleteMetadataBackup', configArchiveId],
          ['deleteMetadataBackup', poolArchiveId],
          ['deleteVmBackupsNg', [vmArchiveId, otherVmArchiveId], true],
        ]
      )
    })

    it('does not merge the disks right away by default', async () => {
      const { calls, service } = createService()

      await service.deleteBackupArchives([vmArchiveId])

      assert.deepEqual(calls, [['deleteVmBackupsNg', [vmArchiveId], false]])
    })

    it('rejects an id that is not an archive id before deleting anything', async () => {
      const { calls, service } = createService()

      await assert.rejects(
        service.deleteBackupArchives([
          vmArchiveId,
          `${backupRepositoryId}/xo-vm-backups/../../etc/passwd`,
        ] as AnyXoBackupArchive['id'][]),
        (error: unknown) => noSuchObject.is(error, { type: 'backup-archive' })
      )
      assert.deepEqual(calls, [])
    })

    it('attempts every deletion when one fails, then throws its error', async () => {
      const { calls, service } = createService({ failingIds: [configArchiveId] })

      await assert.rejects(service.deleteBackupArchives([configArchiveId, poolArchiveId, vmArchiveId]), {
        message: `cannot delete ${configArchiveId}`,
      })
      assert.equal(calls.length, 3)
    })
  })
})
