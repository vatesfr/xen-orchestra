import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { noSuchObject } from 'xo-common/api-errors.js'
import { Task } from '@vates/task'
import type {
  AnyXoBackupArchive,
  XoBackupRepository,
  XoConfigBackupArchive,
  XoPool,
  XoPoolBackupArchive,
  XoSr,
  XoVmBackupArchive,
} from '@vates/types'

import { BackupArchiveService } from './backup-archive.service.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'

const BR_ID = '231264c3-af43-4ec0-a3be-394c5b1fdbfc'
const VM_ID = '6ef7c09e-677b-1e6f-0546-7ab30413c61c'
const SCHEDULE_ID = '8ddeba02-4bb1-4f4d-9b0c-22fbb1f0e2a1'
const POOL_ID = 'b7569d99-30f8-178a-7d94-801de3e29b5b'
const SR_ID = 'c4284e12-37c9-7967-b9e8-83ef229c3e03' as XoSr['id']
const RESTORED_VM_ID = '613f541c-4bed-fc77-7ca8-2db6b68f079c'

const ARCHIVE_ID = `${BR_ID}//xo-vm-backups/${VM_ID}/20250801T080832Z.json` as XoVmBackupArchive['id']

const isNoSuchBackupArchive = (error: unknown) => noSuchObject.is(error, { type: 'backup-archive' })

function createRestoreService() {
  const calls: unknown[][] = []
  const xoApp = {
    listVmBackupsNg: async () => ({ [BR_ID]: { [VM_ID]: [{ id: ARCHIVE_ID }] } }),
    importVmBackupNg: async (...args: unknown[]) => {
      calls.push(args)
      return RESTORED_VM_ID
    },
  }
  const service = new BackupArchiveService({ xoApp } as unknown as RestApi)

  return { calls, service }
}

describe('BackupArchiveService.restoreVm', () => {
  it('restores the archive on the SR and returns the id of the restored VM', async () => {
    const { calls, service } = createRestoreService()
    const settings = { newMacAddresses: true, mapVdisSrs: { 'vdi-uuid': { type: 'ignore' as const } } }

    assert.equal(await service.restoreVm(ARCHIVE_ID, SR_ID, settings), RESTORED_VM_ID)
    assert.deepEqual(calls, [[ARCHIVE_ID, SR_ID, settings]])
  })

  it('rejects an unknown VM backup archive without restoring anything', async () => {
    const { calls, service } = createRestoreService()
    const unknownId = `${BR_ID}//xo-vm-backups/${VM_ID}/20250802T080832Z.json` as XoVmBackupArchive['id']

    await assert.rejects(service.restoreVm(unknownId, SR_ID), isNoSuchBackupArchive)
    assert.deepEqual(calls, [])
  })

  for (const [label, id] of [
    ['an XO config backup archive', `${BR_ID}/xo-config-backups/${SCHEDULE_ID}/20250801T080832Z`],
    ['a pool metadata backup archive', `${BR_ID}/xo-pool-metadata-backups/${SCHEDULE_ID}/${POOL_ID}/20250801T080832Z`],
    ['a malformed id', 'not-a-backup-archive-id'],
    ['an id with an extra segment', `${ARCHIVE_ID}/extra`],
    ['a path traversal', `${BR_ID}//xo-vm-backups/../${VM_ID}/20250801T080832Z.json`],
    ['constructor', 'constructor'],
    ['__proto__', '__proto__'],
    ['an empty id', ''],
  ] as const) {
    it(`rejects ${label} without restoring anything`, async () => {
      const { calls, service } = createRestoreService()

      await assert.rejects(service.restoreVm(id as XoVmBackupArchive['id'], SR_ID), isNoSuchBackupArchive)
      assert.deepEqual(calls, [])
    })
  }
})

const backupRepositoryId = '231264c3-af43-4ec0-a3be-394c5b1fdbfc'
const otherBackupRepositoryId = '0c1d4f3e-5a6b-4c7d-8e9f-a0b1c2d3e4f5'
const scheduleId = '8db1c2da-2635-436f-8f78-62079fea3aa6'
const poolUuid = 'b7569d99-30f8-178a-7d94-801de3e29b5b'
const vmUuid = '6ef7c09e-677b-1e6f-0546-7ab30413c61c'

const vmArchiveId = `${backupRepositoryId}//xo-vm-backups/${vmUuid}/20250801T080832Z.json` as AnyXoBackupArchive['id']
const otherVmArchiveId =
  `${backupRepositoryId}//xo-vm-backups/${vmUuid}/20250802T080832Z.json` as AnyXoBackupArchive['id']
const otherBrVmArchiveId =
  `${otherBackupRepositoryId}//xo-vm-backups/${vmUuid}/20250801T080832Z.json` as AnyXoBackupArchive['id']
const configArchiveId =
  `${backupRepositoryId}/xo-config-backups/${scheduleId}/20250801T080832Z` as AnyXoBackupArchive['id']
const poolArchiveId =
  `${backupRepositoryId}/xo-pool-metadata-backups/${scheduleId}/${poolUuid}/20250801T080832Z` as XoPoolBackupArchive['id']
const unknownPoolArchiveId =
  `${backupRepositoryId}/xo-pool-metadata-backups/${scheduleId}/${poolUuid}/19700101T000000Z` as XoPoolBackupArchive['id']
const otherPoolUuid = '355ee47d-ff4c-4924-3db2-fd86ae629676'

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

const archiveId = configArchiveId as XoConfigBackupArchive['id']

const makeArchive = (id: XoConfigBackupArchive['id']) =>
  ({ id, backupRepository: id.split('/')[0], type: 'xo-config-backup' }) as XoConfigBackupArchive

const makePoolArchive = (id: XoPoolBackupArchive['id']) =>
  ({
    id,
    backupRepository: id.split('/')[0],
    pool: { uuid: id.split('/')[3] },
    type: 'xo-pool-metadata-backup',
  }) as XoPoolBackupArchive

function createConfigService({ restoreError }: { restoreError?: Error } = {}) {
  const calls: unknown[][] = []

  const restApi = {
    getObject: (id: string, type: string) => {
      calls.push(['getObject', id, type])
      if (id !== otherPoolUuid) {
        throw noSuchObject(id, type)
      }
      return { id, uuid: otherPoolUuid, type: 'pool' }
    },
    xoApp: {
      getPoolMetadataBackup: async (id: XoPoolBackupArchive['id']) => {
        calls.push(['getPoolMetadataBackup', id])
        return id === poolArchiveId ? makePoolArchive(id) : undefined
      },
      listMetadataBackups: async (backupRepositoryIds: XoBackupRepository['id'][]) => {
        calls.push(['listMetadataBackups', backupRepositoryIds])
        return {
          xo: { [backupRepositoryId]: [makeArchive(archiveId)] },
          pool: { [backupRepositoryId]: { [poolUuid]: [{ id: poolArchiveId }] } },
        }
      },
      restoreMetadataBackup: async (params: unknown) => {
        calls.push(['restoreMetadataBackup', params])
        if (restoreError !== undefined) {
          throw restoreError
        }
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

// ids that must never reach restoreMetadataBackup(), which would import an XO config from an XO config archive id
const NOT_POOL_ARCHIVE_IDS = [
  ['an XO config archive id', archiveId],
  ['a VM archive id', `${backupRepositoryId}/xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/20250801T080832Z.json`],
  ['an id without backup repository', `/xo-pool-metadata-backups/${scheduleId}/${poolUuid}/20250801T080832Z`],
  ['an id without timestamp', `${backupRepositoryId}/xo-pool-metadata-backups/${scheduleId}/${poolUuid}`],
  ['an id with an extra segment', `${poolArchiveId}/data`],
  ['an id with an empty segment', `${backupRepositoryId}/xo-pool-metadata-backups/${scheduleId}//20250801T080832Z`],
  [
    'an id with a parent directory segment',
    `${backupRepositoryId}/xo-pool-metadata-backups/${scheduleId}/../20250801T080832Z`,
  ],
  ...['constructor', '__proto__', 'toString'].map(
    poolSegment =>
      [
        `an id whose pool segment is "${poolSegment}"`,
        `${backupRepositoryId}/xo-pool-metadata-backups/${scheduleId}/${poolSegment}/20250801T080832Z`,
      ] as const
  ),
  ['an empty id', ''],
] as const

const hasRestored = (calls: unknown[][]) => calls.some(([method]) => method === 'restoreMetadataBackup')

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

    for (const archiveId of [configArchiveId, poolArchiveId]) {
      it(`rejects a doubled slash in ${archiveId.split('/')[1]} ids before deleting anything`, async () => {
        const { calls, service } = createService()

        await assert.rejects(
          service.deleteBackupArchives([archiveId.replace('/', '//') as AnyXoBackupArchive['id']]),
          (error: unknown) => noSuchObject.is(error, { type: 'backup-archive' })
        )
        assert.deepEqual(calls, [])
      })
    }

    it('attempts every deletion when one fails, then throws its error', async () => {
      const { calls, service } = createService({ failingIds: [configArchiveId] })

      await assert.rejects(service.deleteBackupArchives([configArchiveId, poolArchiveId, vmArchiveId]), {
        message: `cannot delete ${configArchiveId}`,
      })
      assert.equal(calls.length, 3)
    })

    it('deletes a duplicate id once', async () => {
      const { calls, service } = createService()

      await service.deleteBackupArchives([configArchiveId, vmArchiveId, configArchiveId, vmArchiveId])

      assert.deepEqual(
        calls.sort((a, b) => String(a).localeCompare(String(b))),
        [
          ['deleteMetadataBackup', configArchiveId],
          ['deleteVmBackupsNg', [vmArchiveId], false],
        ]
      )
    })

    it('deletes the VM archives of each backup repository in a separate sub-task that names them', async () => {
      const { calls, service } = createService({ failingIds: [otherBrVmArchiveId] })
      const events: {
        type: string
        id: string
        parentId?: string
        properties?: { archiveIds: string[] }
        status?: string
      }[] = []
      const task = new Task({ properties: { name: 'delete backup archives' }, onProgress: event => events.push(event) })

      await assert.rejects(
        task.run(() => service.deleteBackupArchives([vmArchiveId, otherBrVmArchiveId, configArchiveId])),
        { message: `cannot delete ${otherBrVmArchiveId}` }
      )

      assert.equal(calls.length, 3)
      const statusBySubtaskId = new Map(
        events.filter(({ type }) => type === 'end').map(({ id, status }) => [id, status])
      )
      assert.deepEqual(
        events
          .filter(({ type, parentId }) => type === 'start' && parentId === task.id)
          .map(({ id, properties }) => [properties?.archiveIds, statusBySubtaskId.get(id)])
          .sort((a, b) => String(a).localeCompare(String(b))),
        [
          [[vmArchiveId], 'success'],
          [[configArchiveId], 'success'],
          [[otherBrVmArchiveId], 'failure'],
        ].sort((a, b) => String(a).localeCompare(String(b)))
      )
    })
  })

  describe('getConfigBackupArchive', () => {
    it('returns the archive, listing only its backup repository', async () => {
      const { calls, service } = createConfigService()

      assert.deepEqual(await service.getConfigBackupArchive(archiveId), makeArchive(archiveId))
      assert.deepEqual(calls, [['listMetadataBackups', [backupRepositoryId]]])
    })

    it('throws noSuchObject on an unknown archive', async () => {
      const { service } = createConfigService()
      const unknownId =
        `${backupRepositoryId}/xo-config-backups/${scheduleId}/19700101T000000Z` as XoConfigBackupArchive['id']

      await assert.rejects(service.getConfigBackupArchive(unknownId), isNoSuchObject)
    })

    for (const [label, id] of NOT_XO_CONFIG_ARCHIVE_IDS) {
      it(`throws noSuchObject on ${label} without listing anything`, async () => {
        const { calls, service } = createConfigService()

        await assert.rejects(service.getConfigBackupArchive(id as XoConfigBackupArchive['id']), isNoSuchObject)
        assert.deepEqual(calls, [])
      })
    }
  })

  describe('restoreXoConfig', () => {
    it('restores an existing XO config archive', async () => {
      const { calls, service } = createConfigService()

      await service.restoreXoConfig(archiveId)

      assert.deepEqual(calls.at(-1), ['restoreMetadataBackup', { id: archiveId }])
    })

    for (const [label, id] of [
      ...NOT_XO_CONFIG_ARCHIVE_IDS,
      ['an unknown archive', `${backupRepositoryId}/xo-config-backups/${scheduleId}/19700101T000000Z`],
    ] as const) {
      it(`never restores ${label}`, async () => {
        const { calls, service } = createConfigService()

        await assert.rejects(service.restoreXoConfig(id as XoConfigBackupArchive['id']), isNoSuchObject)
        assert.equal(
          calls.some(([method]) => method === 'restoreMetadataBackup'),
          false
        )
      })
    }
  })

  describe('getPoolBackupArchive', () => {
    it('returns the archive, reading it without listing its backup repository', async () => {
      const { calls, service } = createConfigService()

      assert.deepEqual(await service.getPoolBackupArchive(poolArchiveId), makePoolArchive(poolArchiveId))
      assert.deepEqual(calls, [['getPoolMetadataBackup', poolArchiveId]])
    })

    it('is used by getBackupArchive for a pool metadata archive id', async () => {
      const { calls, service } = createConfigService()

      assert.deepEqual(await service.getBackupArchive(poolArchiveId), makePoolArchive(poolArchiveId))
      assert.deepEqual(calls, [['getPoolMetadataBackup', poolArchiveId]])
    })

    it('throws noSuchObject on an unknown archive', async () => {
      const { service } = createConfigService()

      await assert.rejects(service.getPoolBackupArchive(unknownPoolArchiveId), isNoSuchObject)
    })

    for (const [label, id] of NOT_POOL_ARCHIVE_IDS) {
      it(`throws noSuchObject on ${label} without reading anything`, async () => {
        const { calls, service } = createConfigService()

        await assert.rejects(service.getPoolBackupArchive(id as XoPoolBackupArchive['id']), isNoSuchObject)
        assert.deepEqual(calls, [])
      })
    }
  })

  describe('restorePoolMetadata', () => {
    it('restores on the pool of the archive by default', async () => {
      const { calls, service } = createConfigService()

      await service.restorePoolMetadata(poolArchiveId)

      assert.deepEqual(calls.at(-1), ['restoreMetadataBackup', { id: poolArchiveId, poolUuid }])
    })

    it('restores on the given pool', async () => {
      const { calls, service } = createConfigService()

      await service.restorePoolMetadata(poolArchiveId, otherPoolUuid as XoPool['id'])

      assert.deepEqual(calls.at(-1), ['restoreMetadataBackup', { id: poolArchiveId, poolUuid: otherPoolUuid }])
    })

    it('never restores on an unknown pool', async () => {
      const { calls, service } = createConfigService()

      await assert.rejects(service.restorePoolMetadata(poolArchiveId, 'unknown' as XoPool['id']), error =>
        noSuchObject.is(error, { type: 'pool' })
      )
      assert.equal(hasRestored(calls), false)
    })

    for (const [label, id] of [...NOT_POOL_ARCHIVE_IDS, ['an unknown archive', unknownPoolArchiveId]] as const) {
      it(`never restores ${label}`, async () => {
        const { calls, service } = createConfigService()

        await assert.rejects(service.restorePoolMetadata(id as XoPoolBackupArchive['id']), isNoSuchObject)
        assert.equal(hasRestored(calls), false)
      })
    }

    it('rejects when the restore fails', async () => {
      const restoreError = new Error('restore failed')
      const { service } = createConfigService({ restoreError })

      await assert.rejects(service.restorePoolMetadata(poolArchiveId), restoreError)
    })
  })
})
