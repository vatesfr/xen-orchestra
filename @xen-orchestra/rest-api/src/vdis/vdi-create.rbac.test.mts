import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'
import { fetchMiddlewares } from 'tsoa'
import type { NextFunction, Response } from 'express'

import type { AuthenticatedRequest } from '../helpers/helper.type.mjs'
import { iocContainer } from '../ioc/ioc.mjs'
import { ACL_MIDDLEWARE_NAME } from '../middlewares/acl.middleware.mjs'
import { PoolController } from '../pools/pool.controller.mjs'
import { RestApi } from '../rest-api/rest-api.mjs'
import { VdiController } from './vdi.controller.mjs'

const SR_ID = 'c4284e12-37c9-7967-b9e8-83ef229c3e03'
const OTHER_SR_ID = '86a9757d-9c05-9fe0-e79a-8243cb1f37f3'

type Privilege = { action: string; effect: 'allow' | 'deny'; resource: string; selector?: string }

const vdiCreate = (effect: Privilege['effect'], selector?: string): Privilege => ({
  action: 'create',
  effect,
  resource: 'vdi',
  selector,
})

describe('RBAC vdi:create privilege', () => {
  let privileges: Privilege[]

  beforeEach(() => {
    if (iocContainer.isBound(RestApi)) {
      iocContainer.unbind(RestApi)
    }
    iocContainer.bind(RestApi).toConstantValue({
      getCurrentUser: () => ({ id: 'user', permission: 'none' }),
      getObject: (id: string, type: string) => ({ id, type }),
      getXapiObject: (uuid: string) => ({
        uuid,
        $xapi: { getObject: (uuid: string) => ({ uuid, is_default_template: false }) },
      }),
      xoApp: { getAclV2UserPrivileges: async () => privileges },
    } as unknown as RestApi)
  })

  async function isAllowed(method: object, body: object, vdiPrivileges: Privilege[]) {
    privileges = [
      { action: 'create:vm', effect: 'allow', resource: 'pool' },
      { action: 'instantiate', effect: 'allow', resource: 'vm-template' },
      ...vdiPrivileges,
    ]
    const middleware = fetchMiddlewares(method as Parameters<typeof fetchMiddlewares>[0])
      .flat()
      .find(fn => (fn as { name?: string }).name === ACL_MIDDLEWARE_NAME) as unknown as (
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction
    ) => Promise<void>

    const error = await new Promise<Error | undefined>((resolve, reject) => {
      const req = { body, params: { id: 'pool' } } as unknown as AuthenticatedRequest
      middleware(req, {} as Response, resolve as NextFunction).catch(reject)
    })
    if (error !== undefined) {
      assert.equal(error.message, 'not enough privileges')
    }
    return error === undefined
  }

  const createVdi = (body: object, vdiPrivileges: Privilege[]) =>
    isAllowed(VdiController.prototype.createVdi, body, vdiPrivileges)
  const createVm = (vdis: object[], vdiPrivileges: Privilege[]) =>
    isAllowed(PoolController.prototype.createVm, { template: 'template', vdis }, vdiPrivileges)

  for (const [label, isSrAllowed] of [
    ['POST /vdis with srId', (id: string, p: Privilege[]) => createVdi({ srId: id }, p)],
    ['create_vm with srId', (id: string, p: Privilege[]) => createVm([{ srId: id }], p)],
    ['create_vm with the deprecated sr', (id: string, p: Privilege[]) => createVm([{ sr: id }], p)],
    [
      'create_vm with srId on a disk of the template',
      (id: string, p: Privilege[]) => createVm([{ userdevice: '0', srId: id }], p),
    ],
  ] as const) {
    describe(label, () => {
      it('is refused without privilege', async () => {
        assert.equal(await isSrAllowed(SR_ID, []), false)
      })

      for (const property of ['srId', 'sr']) {
        it(`only allows the SR of an allow on ${property}`, async () => {
          const allow = [vdiCreate('allow', `${property}:${SR_ID}`)]
          assert.equal(await isSrAllowed(SR_ID, allow), true)
          assert.equal(await isSrAllowed(OTHER_SR_ID, allow), false)
        })

        it(`only refuses the SR of a deny on ${property}`, async () => {
          const deny = [vdiCreate('allow'), vdiCreate('deny', `${property}:${SR_ID}`)]
          assert.equal(await isSrAllowed(SR_ID, deny), false)
          assert.equal(await isSrAllowed(OTHER_SR_ID, deny), true)
        })
      }
    })
  }

  it('checks the SR which is used when a disk has both srId and sr', async () => {
    for (const property of ['srId', 'sr']) {
      const allow = [vdiCreate('allow', `${property}:${SR_ID}`)]
      assert.equal(await createVm([{ srId: SR_ID, sr: OTHER_SR_ID }], allow), true)
      assert.equal(await createVm([{ srId: OTHER_SR_ID, sr: SR_ID }], allow), false)
    }
  })

  for (const [label, isSizeAllowed] of [
    ['POST /vdis with size', (size: number, p: Privilege[]) => createVdi({ srId: SR_ID, size }, p)],
    [
      'POST /vdis with the deprecated virtual_size',
      (size: number, p: Privilege[]) => createVdi({ srId: SR_ID, virtual_size: size }, p),
    ],
    ['create_vm with size', (size: number, p: Privilege[]) => createVm([{ srId: SR_ID, size }], p)],
  ] as const) {
    for (const property of ['size', 'virtual_size']) {
      it(`applies the selectors on ${property} to ${label}`, async () => {
        const allow = [vdiCreate('allow', `${property}:<=100`)]
        assert.equal(await isSizeAllowed(100, allow), true)
        assert.equal(await isSizeAllowed(101, allow), false)

        const deny = [vdiCreate('allow'), vdiCreate('deny', `${property}:>100`)]
        assert.equal(await isSizeAllowed(100, deny), true)
        assert.equal(await isSizeAllowed(101, deny), false)
      })
    }
  }

  it('checks the size which is used when a VDI has both size and virtual_size', async () => {
    for (const property of ['size', 'virtual_size']) {
      const allow = [vdiCreate('allow', `${property}:<=100`)]
      assert.equal(await createVdi({ srId: SR_ID, size: 100, virtual_size: 101 }, allow), true)
      assert.equal(await createVdi({ srId: SR_ID, size: 101, virtual_size: 100 }, allow), false)
    }
  })

  it('checks every disk of create_vm', async () => {
    const allow = [vdiCreate('allow', `srId:${SR_ID}`)]
    assert.equal(await createVm([{ srId: SR_ID }, { srId: OTHER_SR_ID }], allow), false)
  })

  it('ignores the disks of the template to destroy', async () => {
    const destroy = { destroy: true, userdevice: '0' }
    const allow = [vdiCreate('allow', `srId:${SR_ID}`)]
    assert.equal(await createVm([destroy], []), true)
    assert.equal(await createVm([destroy, { srId: SR_ID }], allow), true)
    assert.equal(await createVm([destroy, { srId: OTHER_SR_ID }], allow), false)
  })
})
