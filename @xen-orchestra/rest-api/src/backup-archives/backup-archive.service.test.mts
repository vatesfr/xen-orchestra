import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { noSuchObject } from 'xo-common/api-errors.js'
import type { XoSr, XoVmBackupArchive } from '@vates/types'

import type { RestApi } from '../rest-api/rest-api.mjs'
import { BackupArchiveService } from './backup-archive.service.mjs'

const BR_ID = '231264c3-af43-4ec0-a3be-394c5b1fdbfc'
const VM_ID = '6ef7c09e-677b-1e6f-0546-7ab30413c61c'
const SCHEDULE_ID = '8ddeba02-4bb1-4f4d-9b0c-22fbb1f0e2a1'
const POOL_ID = 'b7569d99-30f8-178a-7d94-801de3e29b5b'
const SR_ID = 'c4284e12-37c9-7967-b9e8-83ef229c3e03' as XoSr['id']
const RESTORED_VM_ID = '613f541c-4bed-fc77-7ca8-2db6b68f079c'

const ARCHIVE_ID = `${BR_ID}/xo-vm-backups/${VM_ID}/20250801T080832Z.json` as XoVmBackupArchive['id']

const isNoSuchBackupArchive = (error: unknown) => noSuchObject.is(error, { type: 'backup-archive' })

function createService() {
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
    const { calls, service } = createService()
    const settings = { newMacAddresses: true, mapVdisSrs: { 'vdi-uuid': { type: 'ignore' as const } } }

    assert.equal(await service.restoreVm(ARCHIVE_ID, SR_ID, settings), RESTORED_VM_ID)
    assert.deepEqual(calls, [[ARCHIVE_ID, SR_ID, settings]])
  })

  it('rejects an unknown VM backup archive without restoring anything', async () => {
    const { calls, service } = createService()
    const unknownId = `${BR_ID}/xo-vm-backups/${VM_ID}/20250802T080832Z.json` as XoVmBackupArchive['id']

    await assert.rejects(service.restoreVm(unknownId, SR_ID), isNoSuchBackupArchive)
    assert.deepEqual(calls, [])
  })

  for (const [label, id] of [
    ['an XO config backup archive', `${BR_ID}/xo-config-backups/${SCHEDULE_ID}/20250801T080832Z`],
    ['a pool metadata backup archive', `${BR_ID}/xo-pool-metadata-backups/${SCHEDULE_ID}/${POOL_ID}/20250801T080832Z`],
    ['a malformed id', 'not-a-backup-archive-id'],
    ['an id with an extra segment', `${ARCHIVE_ID}/extra`],
    ['a path traversal', `${BR_ID}/xo-vm-backups/../${VM_ID}/20250801T080832Z.json`],
    ['constructor', 'constructor'],
    ['__proto__', '__proto__'],
    ['an empty id', ''],
  ] as const) {
    it(`rejects ${label} without restoring anything`, async () => {
      const { calls, service } = createService()

      await assert.rejects(service.restoreVm(id as XoVmBackupArchive['id'], SR_ID), isNoSuchBackupArchive)
      assert.deepEqual(calls, [])
    })
  }
})
