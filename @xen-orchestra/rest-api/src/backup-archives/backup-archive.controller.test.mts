import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { noSuchObject } from 'xo-common/api-errors.js'
import type { XoPool, XoPoolBackupArchive } from '@vates/types'

import { BackupArchiveController } from './backup-archive.controller.mjs'
import type { BackupArchiveService } from './backup-archive.service.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'

const archivePoolUuid = 'b7569d99-30f8-178a-7d94-801de3e29b5b'
const otherPoolId = '355ee47d-ff4c-4924-3db2-fd86ae629676'
const archiveId = `231264c3-af43-4ec0-a3be-394c5b1fdbfc/xo-pool-metadata-backups/8db1c2da-2635-436f-8f78-62079fea3aa6/${archivePoolUuid}/20250801T080832Z`

function createController({ connectedPools = [archivePoolUuid, otherPoolId] }: { connectedPools?: string[] } = {}) {
  const calls: unknown[][] = []
  const tasks: unknown[] = []
  const restApi = {
    getObject: (id: string, type: string) => {
      if (!connectedPools.includes(id)) {
        throw noSuchObject(id, type)
      }
      return { id, uuid: id, type }
    },
    tasks: {
      create: (properties: unknown) => {
        tasks.push(properties)
        return { id: 'task-1', properties, run: (fn: () => unknown) => fn() }
      },
    },
  } as unknown as RestApi
  const service = {
    getPoolBackupArchive: async (id: XoPoolBackupArchive['id']) => {
      if (id !== archiveId) {
        throw noSuchObject(id, 'backup-archive')
      }
      return { id, pool: { uuid: archivePoolUuid } }
    },
    restorePoolMetadata: async (...args: unknown[]) => {
      calls.push(args)
    },
  } as unknown as BackupArchiveService

  return { calls, controller: new BackupArchiveController(restApi, service), tasks }
}

describe('BackupArchiveController.restorePoolMetadata', () => {
  it('restores on the pool of the archive in a task', async () => {
    const { calls, controller, tasks } = createController()

    await controller.restorePoolMetadata(archiveId, undefined, true)

    assert.deepEqual(calls, [[archiveId, undefined]])
    assert.deepEqual(tasks, [
      {
        name: 'REST API: restore pool metadata',
        objectId: archiveId,
        objectType: 'backup-archive',
        params: undefined,
        type: 'xo:rest-api:action',
      },
    ])
    assert.equal(controller.getStatus(), 204)
  })

  it('restores on the given pool and records the body in the task', async () => {
    const { calls, controller, tasks } = createController()
    const body = { poolId: otherPoolId }

    assert.deepEqual(await controller.restorePoolMetadata(archiveId, body), { taskId: 'task-1' })

    assert.deepEqual(calls, [[archiveId, otherPoolId]])
    assert.deepEqual((tasks[0] as { params: unknown }).params, body)
    assert.equal(controller.getStatus(), 202)
  })

  for (const [label, id, body, connectedPools, type] of [
    ['the archive is unknown', 'unknown', undefined, undefined, 'backup-archive'],
    ['the given pool is unknown', archiveId, { poolId: 'unknown' as XoPool['id'] }, undefined, 'pool'],
    ['the pool of the archive is not connected', archiveId, undefined, [otherPoolId], 'pool'],
  ] as const) {
    it(`throws noSuchObject before creating a task when ${label}`, async () => {
      const { calls, controller, tasks } = createController({ connectedPools: connectedPools as string[] | undefined })

      await assert.rejects(controller.restorePoolMetadata(id, body), error => noSuchObject.is(error, { type }))
      assert.deepEqual(tasks, [])
      assert.deepEqual(calls, [])
    })
  }
})
