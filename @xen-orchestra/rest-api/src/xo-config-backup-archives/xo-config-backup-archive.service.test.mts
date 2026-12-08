import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { noSuchObject } from 'xo-common/api-errors.js'
import type { XoBackupRepository, XoConfigBackupArchive } from '@vates/types'

import { parseXoConfigBackupArchiveId, XoConfigBackupArchiveService } from './xo-config-backup-archive.service.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'

const backupRepositoryId = '231264c3-af43-4ec0-a3be-394c5b1fdbfc' as XoBackupRepository['id']
const otherBackupRepositoryId = '1af95910-01b4-4e87-9c2f-d895cafe0776' as XoBackupRepository['id']
const scheduleId = '8db1c2da-2635-436f-8f78-62079fea3aa6'
const poolUuid = 'b7569d99-30f8-178a-7d94-801de3e29b5b'

const archiveId =
  `${backupRepositoryId}/xo-config-backups/${scheduleId}/20250801T080832Z` as XoConfigBackupArchive['id']
const otherArchiveId =
  `${otherBackupRepositoryId}/xo-config-backups/${scheduleId}/20250918T132942Z` as XoConfigBackupArchive['id']
const poolArchiveId = `${backupRepositoryId}/xo-pool-metadata-backups/${scheduleId}/${poolUuid}/20250801T080832Z`

const makeArchive = (id: XoConfigBackupArchive['id']) =>
  ({ id, backupRepository: id.split('/')[0], type: 'xo-config-backup' }) as XoConfigBackupArchive

function createService() {
  const calls: unknown[][] = []
  const archivesByBackupRepository = {
    [backupRepositoryId]: [makeArchive(archiveId)],
    [otherBackupRepositoryId]: [makeArchive(otherArchiveId)],
  } as Record<XoBackupRepository['id'], XoConfigBackupArchive[]>

  const restApi = {
    xoApp: {
      getAllRemotes: async () => [{ id: backupRepositoryId }, { id: otherBackupRepositoryId }],
      listMetadataBackups: async (backupRepositoryIds: XoBackupRepository['id'][]) => {
        calls.push(['listMetadataBackups', backupRepositoryIds])
        const xo: Record<string, XoConfigBackupArchive[]> = {}
        for (const id of backupRepositoryIds) {
          if (archivesByBackupRepository[id] !== undefined) {
            xo[id] = archivesByBackupRepository[id]
          }
        }
        // a pool archive must never leak in the XO config collection
        return { xo, pool: { [backupRepositoryId]: { [poolUuid]: [{ id: poolArchiveId }] } } }
      },
      restoreMetadataBackup: async (params: unknown) => {
        calls.push(['restoreMetadataBackup', params])
      },
    },
  } as unknown as RestApi

  return { calls, service: new XoConfigBackupArchiveService(restApi) }
}

const isNoSuchObject = (error: unknown) => noSuchObject.is(error, { type: 'xo-config-backup-archive' })

describe('parseXoConfigBackupArchiveId', () => {
  it('returns the backup repository id of an XO config archive id', () => {
    assert.equal(parseXoConfigBackupArchiveId(archiveId), backupRepositoryId)
  })

  for (const [label, id] of [
    ['a pool metadata archive id', poolArchiveId],
    [
      'a VM archive id',
      `${backupRepositoryId}/xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/20250801T080832Z.json`,
    ],
    ['an id without backup repository', `/xo-config-backups/${scheduleId}/20250801T080832Z`],
    ['an id without timestamp', `${backupRepositoryId}/xo-config-backups/${scheduleId}`],
    ['an id with an extra segment', `${archiveId}/data.json`],
    ['an id with an empty segment', `${backupRepositoryId}/xo-config-backups//20250801T080832Z`],
    ['an id with a parent directory segment', `${backupRepositoryId}/xo-config-backups/../20250801T080832Z`],
    ['an empty id', ''],
  ] as const) {
    it(`returns undefined for ${label}`, () => {
      assert.equal(parseXoConfigBackupArchiveId(id), undefined)
    })
  }
})

describe('XoConfigBackupArchiveService', () => {
  describe('getXoConfigBackupArchives', () => {
    it('returns the XO config archives of all backup repositories, without the pool ones', async () => {
      const { calls, service } = createService()

      assert.deepEqual(await service.getXoConfigBackupArchives(), [makeArchive(archiveId), makeArchive(otherArchiveId)])
      assert.deepEqual(calls, [['listMetadataBackups', [backupRepositoryId, otherBackupRepositoryId]]])
    })
  })

  describe('getXoConfigBackupArchive', () => {
    it('returns the archive, listing only its backup repository', async () => {
      const { calls, service } = createService()

      assert.deepEqual(await service.getXoConfigBackupArchive(archiveId), makeArchive(archiveId))
      assert.deepEqual(calls, [['listMetadataBackups', [backupRepositoryId]]])
    })

    it('throws noSuchObject on an unknown archive', async () => {
      const { service } = createService()
      const unknownId =
        `${backupRepositoryId}/xo-config-backups/${scheduleId}/19700101T000000Z` as XoConfigBackupArchive['id']

      await assert.rejects(service.getXoConfigBackupArchive(unknownId), isNoSuchObject)
    })

    it('throws noSuchObject on a pool metadata archive without listing anything', async () => {
      const { calls, service } = createService()

      await assert.rejects(
        service.getXoConfigBackupArchive(poolArchiveId as XoConfigBackupArchive['id']),
        isNoSuchObject
      )
      assert.deepEqual(calls, [])
    })
  })

  describe('restoreXoConfig', () => {
    it('restores an existing XO config archive', async () => {
      const { calls, service } = createService()

      await service.restoreXoConfig(archiveId)

      assert.deepEqual(calls.at(-1), ['restoreMetadataBackup', { id: archiveId }])
    })

    for (const [label, id] of [
      ['a pool metadata archive', poolArchiveId],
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
