import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { noSuchObject } from 'xo-common/api-errors.js'
import type { XoBackupRepository, XoPool, XoPoolBackupArchive } from '@vates/types'

import {
  parsePoolMetadataBackupArchiveId,
  PoolMetadataBackupArchiveService,
} from './pool-metadata-backup-archive.service.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'

const backupRepositoryId = '231264c3-af43-4ec0-a3be-394c5b1fdbfc' as XoBackupRepository['id']
const otherBackupRepositoryId = '1af95910-01b4-4e87-9c2f-d895cafe0776' as XoBackupRepository['id']
const disabledBackupRepositoryId = '5c0e3d1a-7b2f-4e63-9a41-2f8d6c7b9e10' as XoBackupRepository['id']
const scheduleId = '8db1c2da-2635-436f-8f78-62079fea3aa6'
const poolUuid = 'b7569d99-30f8-178a-7d94-801de3e29b5b' as XoPool['uuid']
const otherPoolUuid = '355ee47d-ff4c-4924-3db2-fd86ae629676' as XoPool['uuid']

const archiveId =
  `${backupRepositoryId}/xo-pool-metadata-backups/${scheduleId}/${poolUuid}/20250801T080832Z` as XoPoolBackupArchive['id']
const otherPoolArchiveId =
  `${backupRepositoryId}/xo-pool-metadata-backups/${scheduleId}/${otherPoolUuid}/20250801T080832Z` as XoPoolBackupArchive['id']
const otherArchiveId =
  `${otherBackupRepositoryId}/xo-pool-metadata-backups/${scheduleId}/${poolUuid}/20250918T132942Z` as XoPoolBackupArchive['id']
const unknownArchiveId =
  `${backupRepositoryId}/xo-pool-metadata-backups/${scheduleId}/${poolUuid}/19700101T000000Z` as XoPoolBackupArchive['id']
const xoConfigArchiveId = `${backupRepositoryId}/xo-config-backups/${scheduleId}/20250801T080832Z`

const makeArchive = (id: XoPoolBackupArchive['id']) =>
  ({
    id,
    backupRepository: id.split('/')[0],
    pool: { uuid: id.split('/')[3] },
    type: 'xo-pool-metadata-backup',
  }) as XoPoolBackupArchive

function createService({ restoreError }: { restoreError?: Error } = {}) {
  const calls: unknown[][] = []
  const archivesByBackupRepository = {
    [backupRepositoryId]: {
      [poolUuid]: [makeArchive(archiveId)],
      [otherPoolUuid]: [makeArchive(otherPoolArchiveId)],
    },
    [otherBackupRepositoryId]: { [poolUuid]: [makeArchive(otherArchiveId)] },
  } as Record<XoBackupRepository['id'], Record<XoPool['id'], XoPoolBackupArchive[]>>

  const restApi = {
    getObject: (id: string, type: string) => {
      calls.push(['getObject', id, type])
      if (id !== otherPoolUuid) {
        throw noSuchObject(id, type)
      }
      return { id, uuid: otherPoolUuid, type: 'pool' }
    },
    xoApp: {
      getAllRemotes: async () => [
        { id: backupRepositoryId, enabled: true },
        { id: otherBackupRepositoryId, enabled: true },
        { id: disabledBackupRepositoryId, enabled: false },
      ],
      listMetadataBackups: async (backupRepositoryIds: XoBackupRepository['id'][]) => {
        calls.push(['listMetadataBackups', backupRepositoryIds])
        const pool: Record<string, Record<string, XoPoolBackupArchive[]>> = {}
        for (const id of backupRepositoryIds) {
          if (archivesByBackupRepository[id] !== undefined) {
            pool[id] = archivesByBackupRepository[id]
          }
        }
        // an XO config archive must never leak in the pool metadata collection
        return { xo: { [backupRepositoryId]: [{ id: xoConfigArchiveId }] }, pool }
      },
      getPoolMetadataBackup: async (id: XoPoolBackupArchive['id']) => {
        calls.push(['getPoolMetadataBackup', id])
        return Object.values(archivesByBackupRepository)
          .flatMap(archivesByPool => Object.values(archivesByPool).flat())
          .find(archive => archive.id === id)
      },
      restoreMetadataBackup: async (params: unknown) => {
        calls.push(['restoreMetadataBackup', params])
        if (restoreError !== undefined) {
          throw restoreError
        }
      },
    },
  } as unknown as RestApi

  return { calls, service: new PoolMetadataBackupArchiveService(restApi) }
}

const isNoSuchArchive = (error: unknown) => noSuchObject.is(error, { type: 'pool-metadata-backup-archive' })
const hasRestored = (calls: unknown[][]) => calls.some(([method]) => method === 'restoreMetadataBackup')

describe('parsePoolMetadataBackupArchiveId', () => {
  it('returns the backup repository id and the pool UUID of a pool metadata archive id', () => {
    assert.deepEqual(parsePoolMetadataBackupArchiveId(archiveId), { backupRepositoryId, poolUuid })
  })

  for (const [label, id] of [
    ['an XO config archive id', xoConfigArchiveId],
    [
      'a VM archive id',
      `${backupRepositoryId}/xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/20250801T080832Z.json`,
    ],
    ['an id without backup repository', `/xo-pool-metadata-backups/${scheduleId}/${poolUuid}/20250801T080832Z`],
    ['an id without timestamp', `${backupRepositoryId}/xo-pool-metadata-backups/${scheduleId}/${poolUuid}`],
    ['an id with an extra segment', `${archiveId}/data`],
    ['an id with an empty segment', `${backupRepositoryId}/xo-pool-metadata-backups/${scheduleId}//20250801T080832Z`],
    [
      'an id with a parent directory segment',
      `${backupRepositoryId}/xo-pool-metadata-backups/${scheduleId}/../20250801T080832Z`,
    ],
    ['an empty id', ''],
  ] as const) {
    it(`returns undefined for ${label}`, () => {
      assert.equal(parsePoolMetadataBackupArchiveId(id), undefined)
    })
  }
})

describe('PoolMetadataBackupArchiveService', () => {
  describe('getPoolMetadataBackupArchives', () => {
    it('returns the pool metadata archives of all enabled backup repositories and pools, without the XO config ones', async () => {
      const { calls, service } = createService()

      assert.deepEqual(await service.getPoolMetadataBackupArchives(), [
        makeArchive(archiveId),
        makeArchive(otherPoolArchiveId),
        makeArchive(otherArchiveId),
      ])
      assert.deepEqual(calls, [['listMetadataBackups', [backupRepositoryId, otherBackupRepositoryId]]])
    })
  })

  describe('getPoolMetadataBackupArchive', () => {
    it('returns the archive, reading it without listing its backup repository', async () => {
      const { calls, service } = createService()

      assert.deepEqual(await service.getPoolMetadataBackupArchive(archiveId), makeArchive(archiveId))
      assert.deepEqual(calls, [['getPoolMetadataBackup', archiveId]])
    })

    it('throws noSuchObject on an unknown archive', async () => {
      const { service } = createService()

      await assert.rejects(service.getPoolMetadataBackupArchive(unknownArchiveId), isNoSuchArchive)
    })

    for (const poolSegment of ['constructor', '__proto__', 'toString']) {
      it(`throws noSuchObject when the pool segment of the id is "${poolSegment}"`, async () => {
        const { service } = createService()

        await assert.rejects(
          service.getPoolMetadataBackupArchive(
            `${backupRepositoryId}/xo-pool-metadata-backups/${scheduleId}/${poolSegment}/20250801T080832Z` as XoPoolBackupArchive['id']
          ),
          isNoSuchArchive
        )
      })
    }

    it('throws noSuchObject on an XO config archive without reading anything', async () => {
      const { calls, service } = createService()

      await assert.rejects(
        service.getPoolMetadataBackupArchive(xoConfigArchiveId as XoPoolBackupArchive['id']),
        isNoSuchArchive
      )
      assert.deepEqual(calls, [])
    })
  })

  describe('restorePoolMetadata', () => {
    it('restores on the pool of the archive by default', async () => {
      const { calls, service } = createService()

      await service.restorePoolMetadata(archiveId)

      assert.deepEqual(calls.at(-1), ['restoreMetadataBackup', { id: archiveId, poolUuid }])
    })

    it('restores on the given pool', async () => {
      const { calls, service } = createService()

      await service.restorePoolMetadata(archiveId, otherPoolUuid as string as XoPool['id'])

      assert.deepEqual(calls.at(-1), ['restoreMetadataBackup', { id: archiveId, poolUuid: otherPoolUuid }])
    })

    it('never restores on an unknown pool', async () => {
      const { calls, service } = createService()

      await assert.rejects(service.restorePoolMetadata(archiveId, 'unknown' as XoPool['id']), error =>
        noSuchObject.is(error, { type: 'pool' })
      )
      assert.equal(hasRestored(calls), false)
    })

    for (const [label, id] of [
      ['an XO config archive', xoConfigArchiveId],
      ['an unknown archive', unknownArchiveId],
    ] as const) {
      it(`never restores ${label}`, async () => {
        const { calls, service } = createService()

        await assert.rejects(service.restorePoolMetadata(id as XoPoolBackupArchive['id']), isNoSuchArchive)
        assert.equal(hasRestored(calls), false)
      })
    }

    it('rejects when the restore fails', async () => {
      const restoreError = new Error('restore failed')
      const { service } = createService({ restoreError })

      await assert.rejects(service.restorePoolMetadata(archiveId), restoreError)
    })
  })
})
