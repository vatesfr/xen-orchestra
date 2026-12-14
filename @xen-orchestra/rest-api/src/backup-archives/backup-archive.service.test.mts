import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { noSuchObject } from 'xo-common/api-errors.js'
import type { XoBackupRepository, XoConfigBackupArchive } from '@vates/types'

import { BackupArchiveService } from './backup-archive.service.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'

const backupRepositoryId = '231264c3-af43-4ec0-a3be-394c5b1fdbfc' as XoBackupRepository['id']
const scheduleId = '8db1c2da-2635-436f-8f78-62079fea3aa6'
const poolUuid = 'b7569d99-30f8-178a-7d94-801de3e29b5b'

const archiveId =
  `${backupRepositoryId}/xo-config-backups/${scheduleId}/20250801T080832Z` as XoConfigBackupArchive['id']
const poolArchiveId = `${backupRepositoryId}/xo-pool-metadata-backups/${scheduleId}/${poolUuid}/20250801T080832Z`

const makeArchive = (id: XoConfigBackupArchive['id']) =>
  ({ id, backupRepository: id.split('/')[0], type: 'xo-config-backup' }) as XoConfigBackupArchive

function createService() {
  const calls: unknown[][] = []

  const restApi = {
    xoApp: {
      listMetadataBackups: async (backupRepositoryIds: XoBackupRepository['id'][]) => {
        calls.push(['listMetadataBackups', backupRepositoryIds])
        return {
          xo: { [backupRepositoryId]: [makeArchive(archiveId)] },
          pool: { [backupRepositoryId]: { [poolUuid]: [{ id: poolArchiveId }] } },
        }
      },
      restoreMetadataBackup: async (params: unknown) => {
        calls.push(['restoreMetadataBackup', params])
      },
    },
  } as unknown as RestApi

  return { calls, service: new BackupArchiveService(restApi) }
}

const isNoSuchObject = (error: unknown) => noSuchObject.is(error, { type: 'backup-archive' })

// ids that must never reach restoreMetadataBackup(), which would restore a pool from a pool archive id
const NOT_XO_CONFIG_ARCHIVE_IDS = [
  ['a pool metadata archive id', poolArchiveId],
  ['a VM archive id', `${backupRepositoryId}/xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/20250801T080832Z.json`],
  ['an id without backup repository', `/xo-config-backups/${scheduleId}/20250801T080832Z`],
  ['an id without timestamp', `${backupRepositoryId}/xo-config-backups/${scheduleId}`],
  ['an id with an extra segment', `${archiveId}/data.json`],
  ['an id with an empty segment', `${backupRepositoryId}/xo-config-backups//20250801T080832Z`],
  ['an id with a parent directory segment', `${backupRepositoryId}/xo-config-backups/../20250801T080832Z`],
  ['an empty id', ''],
] as const

describe('BackupArchiveService', () => {
  describe('getConfigBackupArchive', () => {
    it('returns the archive, listing only its backup repository', async () => {
      const { calls, service } = createService()

      assert.deepEqual(await service.getConfigBackupArchive(archiveId), makeArchive(archiveId))
      assert.deepEqual(calls, [['listMetadataBackups', [backupRepositoryId]]])
    })

    it('throws noSuchObject on an unknown archive', async () => {
      const { service } = createService()
      const unknownId =
        `${backupRepositoryId}/xo-config-backups/${scheduleId}/19700101T000000Z` as XoConfigBackupArchive['id']

      await assert.rejects(service.getConfigBackupArchive(unknownId), isNoSuchObject)
    })

    for (const [label, id] of NOT_XO_CONFIG_ARCHIVE_IDS) {
      it(`throws noSuchObject on ${label} without listing anything`, async () => {
        const { calls, service } = createService()

        await assert.rejects(service.getConfigBackupArchive(id as XoConfigBackupArchive['id']), isNoSuchObject)
        assert.deepEqual(calls, [])
      })
    }
  })

  describe('restoreXoConfig', () => {
    it('restores an existing XO config archive', async () => {
      const { calls, service } = createService()

      await service.restoreXoConfig(archiveId)

      assert.deepEqual(calls.at(-1), ['restoreMetadataBackup', { id: archiveId }])
    })

    for (const [label, id] of [
      ...NOT_XO_CONFIG_ARCHIVE_IDS,
      ['an unknown archive', `${backupRepositoryId}/xo-config-backups/${scheduleId}/19700101T000000Z`],
    ] as const) {
      it(`never restores ${label}`, async () => {
        const { calls, service } = createService()

        await assert.rejects(service.restoreXoConfig(id as XoConfigBackupArchive['id']), isNoSuchObject)
        assert.equal(
          calls.some(([method]) => method === 'restoreMetadataBackup'),
          false
        )
      })
    }
  })
})
