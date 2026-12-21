import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'
import { fetchMiddlewares } from 'tsoa'
import type { NextFunction, Response } from 'express'
import { forbiddenOperation, invalidParameters, noSuchObject } from 'xo-common/api-errors.js'

import type { AuthenticatedRequest } from '../helpers/helper.type.mjs'
import { iocContainer } from '../ioc/ioc.mjs'
import { ACL_MIDDLEWARE_NAME } from '../middlewares/acl.middleware.mjs'
import { expressAuthentication } from '../middlewares/authentication.middleware.mjs'
import { RestApi } from '../rest-api/rest-api.mjs'
import { BackupArchiveController, getArchiveIdsToCheckForDeletion } from './backup-archive.controller.mjs'
import { BackupArchiveService } from './backup-archive.service.mjs'

const ARCHIVE_ID =
  '231264c3-af43-4ec0-a3be-394c5b1fdbfc//xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/20250801T080832Z.json'
const CONFIG_ARCHIVE_ID =
  '231264c3-af43-4ec0-a3be-394c5b1fdbfc/xo-config-backups/8ddeba02-4bb1-4f4d-9b0c-22fbb1f0e2a1/20250801T080832Z'
const SR_ID = 'c4284e12-37c9-7967-b9e8-83ef229c3e03'
const OTHER_SR_ID = '86a9757d-9c05-9fe0-e79a-8243cb1f37f3'
const CACHE_SR_ID = '4cb0d74e-a7c1-0b7d-46e3-09382c012abb'
const HOST_ID = 'b61a5c92-700e-4966-a13b-00633f03eea8'
const OTHER_HOST_ID = '669df518-4e5d-4d84-b93a-9be2cdcdfca1'
const RESTORED_VM_ID = '613f541c-4bed-fc77-7ca8-2db6b68f079c'
const KNOWN_OBJECTS: Record<string, string> = {
  [SR_ID]: 'SR',
  [OTHER_SR_ID]: 'SR',
  [CACHE_SR_ID]: 'SR',
  [HOST_ID]: 'host',
  [OTHER_HOST_ID]: 'host',
}

describe('BackupArchiveController.restoreVm', () => {
  let tasks: unknown[]
  let restoreCalls: unknown[][]
  let controller: BackupArchiveController
  let archiveMode: 'delta' | 'full'
  let permission: 'admin' | 'none'
  let restApi: RestApi
  let service: BackupArchiveService

  beforeEach(() => {
    tasks = []
    restoreCalls = []
    archiveMode = 'delta'
    permission = 'admin'

    restApi = {
      getCurrentUser: () => ({ id: 'user', permission }),
      getObject: (id: string, type: string) => {
        if (KNOWN_OBJECTS[id] !== type) {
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

    service = {
      getVmBackupArchive: async (id: string) => {
        if (id !== ARCHIVE_ID) {
          throw noSuchObject(id, 'backup-archive')
        }
        return { id, mode: archiveMode, disks: [{ uuid: 'disk-1' }, { uuid: 'disk-2' }, { uuid: 'disk-3' }] }
      },
      restoreVm: async (...args: unknown[]) => {
        restoreCalls.push(args)
        return RESTORED_VM_ID
      },
    } as unknown as BackupArchiveService

    controller = new BackupArchiveController(restApi, service)
  })

  it('restores the archive in a task and returns the id of the restored VM when sync', async () => {
    const body = {
      srId: SR_ID,
      newMacAddresses: true,
      targetByDiskUuid: {
        'disk-1': { type: 'restore' as const, srId: OTHER_SR_ID },
        'disk-2': { type: 'live-mount' as const, hostId: HOST_ID, cacheSrId: CACHE_SR_ID },
        'disk-3': { type: 'ignore' as const },
      },
    }

    assert.deepEqual(await controller.restoreVm(ARCHIVE_ID, body, true), { id: RESTORED_VM_ID })
    assert.equal(controller.getStatus(), 201)
    assert.equal(controller.getHeader('Location'), `/rest/v0/vms/${RESTORED_VM_ID}`)
    // the restore still takes the names of the JSON-RPC API
    assert.deepEqual(restoreCalls, [
      [
        ARCHIVE_ID,
        SR_ID,
        {
          newMacAddresses: true,
          mapVdisSrs: {
            'disk-1': { type: 'restore', sr: OTHER_SR_ID },
            'disk-2': { type: 'live-mount', host: HOST_ID, cacheSr: CACHE_SR_ID },
            'disk-3': { type: 'ignore' },
          },
        },
      ],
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
    assert.deepEqual(restoreCalls, [[ARCHIVE_ID, SR_ID, {}]])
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

  for (const [label, targetByDiskUuid, isExpected] of [
    [
      'an unknown SR in the disk map',
      { 'disk-1': { type: 'restore', srId: 'unknown-sr' } },
      (error: unknown) => noSuchObject.is(error, { id: 'unknown-sr', type: 'SR' }),
    ],
    [
      'an unknown cache SR in the disk map',
      { 'disk-1': { type: 'live-mount', hostId: HOST_ID, cacheSrId: 'unknown-sr' } },
      (error: unknown) => noSuchObject.is(error, { id: 'unknown-sr', type: 'SR' }),
    ],
    [
      'an unknown host in the disk map',
      { 'disk-1': { type: 'live-mount', hostId: 'unknown-host' } },
      (error: unknown) => noSuchObject.is(error, { id: 'unknown-host', type: 'host' }),
    ],
    [
      'a disk which is not part of the archive',
      { 'unknown-disk': { type: 'restore' } },
      (error: unknown) => invalidParameters.is(error),
    ],
    [
      'live mounts on two hosts',
      {
        'disk-1': { type: 'live-mount', hostId: HOST_ID },
        'disk-2': { type: 'live-mount', hostId: OTHER_HOST_ID },
      },
      (error: unknown) => invalidParameters.is(error),
    ],
  ] as const) {
    it(`rejects ${label} before creating the task`, async () => {
      await assert.rejects(controller.restoreVm(ARCHIVE_ID, { srId: SR_ID, targetByDiskUuid }, true), isExpected)
      assert.deepEqual(tasks, [])
      assert.deepEqual(restoreCalls, [])
    })
  }

  it('rejects a disk map on a full backup before creating the task', async () => {
    archiveMode = 'full'

    await assert.rejects(
      controller.restoreVm(ARCHIVE_ID, { srId: SR_ID, targetByDiskUuid: { 'disk-1': { type: 'ignore' } } }, true),
      error => invalidParameters.is(error)
    )
    assert.deepEqual(tasks, [])
    assert.deepEqual(restoreCalls, [])

    // nothing to map: accepted
    assert.deepEqual(await controller.restoreVm(ARCHIVE_ID, { srId: SR_ID, targetByDiskUuid: {} }, true), {
      id: RESTORED_VM_ID,
    })
  })

  it('refuses a live mount to a user who is not an administrator, before creating the task', async () => {
    permission = 'none'

    await assert.rejects(
      controller.restoreVm(
        ARCHIVE_ID,
        { srId: SR_ID, targetByDiskUuid: { 'disk-1': { type: 'live-mount', hostId: HOST_ID } } },
        true
      ),
      forbiddenOperation.is
    )
    assert.deepEqual(tasks, [])
  })

  it('lets a user who is not an administrator restore without live mount', async () => {
    permission = 'none'

    assert.deepEqual(
      await controller.restoreVm(
        ARCHIVE_ID,
        { srId: SR_ID, targetByDiskUuid: { 'disk-1': { type: 'restore', srId: OTHER_SR_ID } } },
        true
      ),
      { id: RESTORED_VM_ID }
    )
  })

  describe('privileges', () => {
    let privileges: unknown[]
    let req: AuthenticatedRequest

    beforeEach(() => {
      privileges = []
      if (iocContainer.isBound(RestApi)) {
        iocContainer.unbind(RestApi)
      }
      iocContainer.bind(RestApi).toConstantValue({
        getCurrentUser: () => ({ id: 'user', permission: 'none' }),
        getObject: restApi.getObject,
        ioc: { get: (id: unknown) => (id === BackupArchiveService ? service : undefined) },
        xoApp: { getAclV2UserPrivileges: async () => privileges },
      } as unknown as RestApi)

      // same inputs as the generated route: the security of the controller and the middlewares of the action
      req = {
        body: {
          srId: SR_ID,
          targetByDiskUuid: {
            'disk-1': { type: 'restore', srId: OTHER_SR_ID },
          },
        },
        params: { id: ARCHIVE_ID },
        res: { locals: { authType: 'token' } },
        route: {
          path: '/backup-archives/:id/actions/restore_vm',
          // express flattens the arrays of middlewares
          stack: fetchMiddlewares(BackupArchiveController.prototype.restoreVm).flat(),
        },
      } as unknown as AuthenticatedRequest
    })

    const runAcl = () =>
      new Promise<unknown>(resolve => {
        const middleware = req.route.stack.find(layer => layer.name === ACL_MIDDLEWARE_NAME) as unknown as (
          req: AuthenticatedRequest,
          res: Response,
          next: NextFunction
        ) => unknown
        middleware(req, {} as Response, resolve as NextFunction)
      })

    const privilege = (resource: string, action: string) => ({ action, effect: 'allow', resource })
    const allPrivileges = () => [
      privilege('backup-archive', 'restore:vm'),
      privilege('backup-archive', 'read'),
      privilege('sr', 'import:vm'),
    ]

    it('is not reserved to the administrators', async () => {
      assert.deepEqual(await expressAuthentication(req, '*', []), { id: 'user', permission: 'none' })
    })

    it('lets a user with every privilege restore', async () => {
      privileges = allPrivileges()

      assert.equal(await runAcl(), undefined)
    })

    for (const [resource, action] of [
      ['backup-archive', 'restore:vm'],
      ['backup-archive', 'read'],
      ['sr', 'import:vm'],
    ] as const) {
      it(`refuses a user without ${resource}:${action}`, async () => {
        privileges = allPrivileges().filter(p => p.resource !== resource || p.action !== action)

        const error = (await runAcl()) as Error
        assert.equal(error?.message, 'not enough privileges')
      })
    }

    it('checks every SR of the disk map, not only srId', async () => {
      privileges = allPrivileges().map(p => (p.resource === 'sr' ? { ...p, selector: `id:${SR_ID}` } : p))

      const error = (await runAcl()) as Error
      assert.equal(error?.message, 'not enough privileges')
    })
  })
})

const archiveId =
  '231264c3-af43-4ec0-a3be-394c5b1fdbfc//xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/20250801T080832Z.json'

function getIds(permission: 'admin' | 'none', body: unknown): string[] {
  const restApi = { getCurrentUser: () => ({ id: 'user-1', permission }) } as unknown as RestApi
  const req = { body } as AuthenticatedRequest
  return getArchiveIdsToCheckForDeletion({ req, restApi })
}

describe('getArchiveIdsToCheckForDeletion()', () => {
  it('checks the privileges of a non-admin user on every archive of the body', () => {
    assert.deepEqual(getIds('none', { ids: [archiveId] }), [archiveId])
  })

  it('checks nothing for a body that is not valid yet, which tsoa rejects afterwards', () => {
    for (const body of [undefined, {}, { ids: archiveId }, { ids: { 0: archiveId } }]) {
      assert.deepEqual(getIds('none', body), [])
    }
  })

  it('checks nothing for an administrator, who needs no privilege', () => {
    assert.deepEqual(getIds('admin', { ids: [archiveId] }), [])
  })
})

describe('BackupArchiveController.estimateRestoreSize', () => {
  const ESTIMATE = { size: 42, disks: {} }

  let estimateCalls: unknown[][]
  let controller: BackupArchiveController
  let archiveMode: 'delta' | 'full'
  let restApi: RestApi
  let service: BackupArchiveService

  beforeEach(() => {
    estimateCalls = []
    archiveMode = 'delta'

    restApi = {
      // an estimate mounts nothing: a user who is not an administrator may name a live mount
      getCurrentUser: () => ({ id: 'user', permission: 'none' }),
      getObject: (id: string, type: string) => {
        if (KNOWN_OBJECTS[id] !== type) {
          throw noSuchObject(id, type)
        }
        return { id, uuid: id, type }
      },
      tasks: {
        create: () => assert.fail('an estimate is a read, not a task'),
      },
    } as unknown as RestApi

    service = {
      getVmBackupArchive: async (id: string) => {
        if (id !== ARCHIVE_ID) {
          throw noSuchObject(id, 'backup-archive')
        }
        return { id, mode: archiveMode, disks: [{ uuid: 'disk-1' }, { uuid: 'disk-2' }, { uuid: 'disk-3' }] }
      },
      estimateRestoreSize: async (...args: unknown[]) => {
        estimateCalls.push(args)
        return ESTIMATE
      },
    } as unknown as BackupArchiveService

    controller = new BackupArchiveController(restApi, service)
  })

  it('returns the estimate, with the settings named as the restore takes them', async () => {
    const body = {
      srId: SR_ID,
      useDifferentialRestore: true,
      targetByDiskUuid: {
        'disk-1': { type: 'restore' as const, srId: OTHER_SR_ID },
        'disk-2': { type: 'live-mount' as const, hostId: HOST_ID, cacheSrId: CACHE_SR_ID },
        'disk-3': { type: 'ignore' as const },
      },
    }

    assert.deepEqual(await controller.estimateRestoreSize(ARCHIVE_ID, body), ESTIMATE)
    assert.deepEqual(estimateCalls, [
      [
        ARCHIVE_ID,
        SR_ID,
        {
          useDifferentialRestore: true,
          mapVdisSrs: {
            'disk-1': { type: 'restore', sr: OTHER_SR_ID },
            'disk-2': { type: 'live-mount', host: HOST_ID, cacheSr: CACHE_SR_ID },
            'disk-3': { type: 'ignore' },
          },
        },
      ],
    ])
  })

  it('passes no settings when none are given', async () => {
    assert.deepEqual(await controller.estimateRestoreSize(ARCHIVE_ID, { srId: SR_ID }), ESTIMATE)
    assert.deepEqual(estimateCalls, [[ARCHIVE_ID, SR_ID, {}]])
  })

  for (const [label, id] of [
    ['an unknown archive', ARCHIVE_ID.replace('20250801', '20250802')],
    ['an XO config backup archive', CONFIG_ARCHIVE_ID],
  ] as const) {
    it(`rejects ${label}`, async () => {
      await assert.rejects(controller.estimateRestoreSize(id, { srId: SR_ID }), error =>
        noSuchObject.is(error, { id, type: 'backup-archive' })
      )
      assert.deepEqual(estimateCalls, [])
    })
  }

  it('rejects an unknown SR', async () => {
    await assert.rejects(controller.estimateRestoreSize(ARCHIVE_ID, { srId: 'unknown-sr' }), error =>
      noSuchObject.is(error, { id: 'unknown-sr', type: 'SR' })
    )
    assert.deepEqual(estimateCalls, [])
  })

  it('rejects a disk which is not part of the archive', async () => {
    await assert.rejects(
      controller.estimateRestoreSize(ARCHIVE_ID, {
        srId: SR_ID,
        targetByDiskUuid: { 'unknown-disk': { type: 'ignore' } },
      }),
      error => invalidParameters.is(error)
    )
    assert.deepEqual(estimateCalls, [])
  })

  it('rejects a disk map on a full backup', async () => {
    archiveMode = 'full'

    await assert.rejects(
      controller.estimateRestoreSize(ARCHIVE_ID, { srId: SR_ID, targetByDiskUuid: { 'disk-1': { type: 'ignore' } } }),
      error => invalidParameters.is(error)
    )
    assert.deepEqual(estimateCalls, [])
  })

  // the same privileges as a restore: an estimate tells which snapshots exist on the destination SRs
  describe('privileges', () => {
    let privileges: unknown[]
    let req: AuthenticatedRequest

    beforeEach(() => {
      privileges = []
      if (iocContainer.isBound(RestApi)) {
        iocContainer.unbind(RestApi)
      }
      iocContainer.bind(RestApi).toConstantValue({
        getCurrentUser: () => ({ id: 'user', permission: 'none' }),
        getObject: restApi.getObject,
        ioc: { get: (id: unknown) => (id === BackupArchiveService ? service : undefined) },
        xoApp: { getAclV2UserPrivileges: async () => privileges },
      } as unknown as RestApi)

      req = {
        body: { srId: SR_ID, targetByDiskUuid: { 'disk-1': { type: 'restore', srId: OTHER_SR_ID } } },
        params: { id: ARCHIVE_ID },
        res: { locals: { authType: 'token' } },
        route: {
          path: '/backup-archives/:id/restore_size',
          stack: fetchMiddlewares(BackupArchiveController.prototype.estimateRestoreSize).flat(),
        },
      } as unknown as AuthenticatedRequest
    })

    const runAcl = () =>
      new Promise<unknown>(resolve => {
        const middleware = req.route.stack.find(layer => layer.name === ACL_MIDDLEWARE_NAME) as unknown as (
          req: AuthenticatedRequest,
          res: Response,
          next: NextFunction
        ) => unknown
        middleware(req, {} as Response, resolve as NextFunction)
      })

    const privilege = (resource: string, action: string) => ({ action, effect: 'allow', resource })
    const allPrivileges = () => [
      privilege('backup-archive', 'restore'),
      privilege('backup-archive', 'read'),
      privilege('sr', 'import:vm'),
    ]

    it('lets a user with every privilege estimate', async () => {
      privileges = allPrivileges()

      assert.equal(await runAcl(), undefined)
    })

    for (const [resource, action] of [
      ['backup-archive', 'restore'],
      ['backup-archive', 'read'],
      ['sr', 'import:vm'],
    ] as const) {
      it(`refuses a user without ${resource}:${action}`, async () => {
        privileges = allPrivileges().filter(p => p.resource !== resource || p.action !== action)

        const error = (await runAcl()) as Error
        assert.equal(error?.message, 'not enough privileges')
      })
    }

    it('checks every SR of the disk map, not only srId', async () => {
      privileges = allPrivileges().map(p => (p.resource === 'sr' ? { ...p, selector: `id:${SR_ID}` } : p))

      const error = (await runAcl()) as Error
      assert.equal(error?.message, 'not enough privileges')
    })
  })
})
