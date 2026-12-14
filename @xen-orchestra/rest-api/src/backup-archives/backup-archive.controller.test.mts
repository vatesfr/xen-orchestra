import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'
import { fetchMiddlewares } from 'tsoa'
import { noSuchObject, unauthorized } from 'xo-common/api-errors.js'

import type { AuthenticatedRequest } from '../helpers/helper.type.mjs'
import { iocContainer } from '../ioc/ioc.mjs'
import { expressAuthentication } from '../middlewares/authentication.middleware.mjs'
import { RestApi } from '../rest-api/rest-api.mjs'
import { BackupArchiveController } from './backup-archive.controller.mjs'
import type { BackupArchiveService } from './backup-archive.service.mjs'

const ARCHIVE_ID =
  '231264c3-af43-4ec0-a3be-394c5b1fdbfc/xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/20250801T080832Z.json'
const CONFIG_ARCHIVE_ID =
  '231264c3-af43-4ec0-a3be-394c5b1fdbfc/xo-config-backups/8ddeba02-4bb1-4f4d-9b0c-22fbb1f0e2a1/20250801T080832Z'
const SR_ID = 'c4284e12-37c9-7967-b9e8-83ef229c3e03'
const RESTORED_VM_ID = '613f541c-4bed-fc77-7ca8-2db6b68f079c'

describe('BackupArchiveController.restoreVm', () => {
  let tasks: unknown[]
  let restoreCalls: unknown[][]
  let controller: BackupArchiveController

  beforeEach(() => {
    tasks = []
    restoreCalls = []

    const restApi = {
      getObject: (id: string, type: string) => {
        if (id !== SR_ID) {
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
      getVmBackupArchive: async (id: string) => {
        if (id !== ARCHIVE_ID) {
          throw noSuchObject(id, 'backup-archive')
        }
        return { id }
      },
      restoreVm: async (...args: unknown[]) => {
        restoreCalls.push(args)
        return RESTORED_VM_ID
      },
    } as unknown as BackupArchiveService

    controller = new BackupArchiveController(restApi, service)
  })

  it('restores the archive in a task and returns the id of the restored VM when sync', async () => {
    const body = { srId: SR_ID, newMacAddresses: true, mapVdisSrs: { 'vdi-uuid': { type: 'ignore' as const } } }

    assert.deepEqual(await controller.restoreVm(ARCHIVE_ID, body, true), { id: RESTORED_VM_ID })
    assert.equal(controller.getStatus(), 201)
    assert.deepEqual(restoreCalls, [
      [ARCHIVE_ID, SR_ID, { newMacAddresses: true, mapVdisSrs: { 'vdi-uuid': { type: 'ignore' } } }],
    ])
    assert.deepEqual(tasks, [
      {
        name: 'REST API: restore VM backup archive',
        objectId: ARCHIVE_ID,
        objectType: 'backup-archive',
        params: body,
        type: 'xo:rest-api:action',
      },
    ])
  })

  it('returns the id of the task when not sync', async () => {
    assert.deepEqual(await controller.restoreVm(ARCHIVE_ID, { srId: SR_ID }), { taskId: 'task-1' })
    assert.equal(controller.getStatus(), 202)
    assert.equal(tasks.length, 1)
  })

  for (const [label, id] of [
    ['an unknown archive', ARCHIVE_ID.replace('20250801', '20250802')],
    ['an XO config backup archive', CONFIG_ARCHIVE_ID],
    ['constructor', 'constructor'],
    ['__proto__', '__proto__'],
  ] as const) {
    it(`rejects ${label} before creating the task`, async () => {
      await assert.rejects(controller.restoreVm(id, { srId: SR_ID }, true), error =>
        noSuchObject.is(error, { id, type: 'backup-archive' })
      )
      assert.deepEqual(tasks, [])
      assert.deepEqual(restoreCalls, [])
    })
  }

  it('rejects an unknown SR before creating the task', async () => {
    await assert.rejects(controller.restoreVm(ARCHIVE_ID, { srId: 'unknown-sr' }, true), error =>
      noSuchObject.is(error, { id: 'unknown-sr', type: 'SR' })
    )
    assert.deepEqual(tasks, [])
    assert.deepEqual(restoreCalls, [])
  })

  it('is refused to a non-admin caller', async () => {
    let permission = 'none'
    if (iocContainer.isBound(RestApi)) {
      iocContainer.unbind(RestApi)
    }
    iocContainer.bind(RestApi).toConstantValue({ getCurrentUser: () => ({ permission }) } as unknown as RestApi)

    // same inputs as the generated route: the security of the controller and the middlewares of the action
    const req = {
      res: { locals: { authType: 'token' } },
      route: {
        path: '/backup-archives/:id/actions/restore_vm',
        stack: fetchMiddlewares(BackupArchiveController.prototype.restoreVm),
      },
    } as unknown as AuthenticatedRequest

    await assert.rejects(expressAuthentication(req, '*', []), error => unauthorized.is(error))

    permission = 'admin'
    assert.deepEqual(await expressAuthentication(req, '*', []), { permission })
  })
})
