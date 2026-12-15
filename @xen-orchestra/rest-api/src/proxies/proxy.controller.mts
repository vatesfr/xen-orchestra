import {
  Body,
  Delete,
  Example,
  Extension,
  Get,
  Middlewares,
  Patch,
  Path,
  Post,
  Query,
  Request,
  Response,
  Route,
  Security,
  SuccessResponse,
  Tags,
} from 'tsoa'
import { inject } from 'inversify'
import { json } from 'express'
import { provide } from 'inversify-binding-decorators'
import type { Request as ExRequest } from 'express'
import type { XoApp, XoProxy, XoVm } from '@vates/types'
import { forbiddenOperation, incorrectState, noSuchObject } from 'xo-common/api-errors.js'

import { acl, actionFromBody } from '../middlewares/acl.middleware.mjs'
import type { UpdateProxyRequestBody } from './proxy.type.mjs'
import { ApiError } from '../helpers/error.helper.mjs'
import {
  asynchronousActionResp,
  badRequestResp,
  forbiddenOperationResp,
  incorrectStateResp,
  internalServerErrorResp,
  invalidParameters as invalidParametersResp,
  noContentResp,
  notFoundResp,
  proxyUnreachableResp,
  resourceAlreadyExists,
  unauthorizedResp,
  type Unbrand,
} from '../open-api/common/response.common.mjs'
import type { CreateActionReturnType } from '../abstract-classes/base-controller.mjs'
import { taskLocation } from '../open-api/oa-examples/task.oa-example.mjs'
import {
  partialProxies,
  proxy,
  proxyHealth,
  proxyIds,
  proxyApplianceUpdaterState,
} from '../open-api/oa-examples/proxy.oa-example.mjs'
import type { SendObjects } from '../helpers/helper.type.mjs'
import { XoController } from '../abstract-classes/xo-controller.mjs'
import { RestApi } from '../rest-api/rest-api.mjs'

/**
 * The vm destroyed along with the proxy for the ACL middleware: empty
 * when the proxy has no vm, or when the proxy or its VM no longer exists
 */
export async function getProxyVms(restApi: RestApi, id: XoProxy['id']): Promise<XoVm[]> {
  try {
    const vmUuid = await restApi.xoApp.getProxyVmUuid(id)
    if (vmUuid === undefined) {
      return []
    }

    return [restApi.getObject<XoVm>(vmUuid, 'VM')]
  } catch (error) {
    if (noSuchObject.is(error)) {
      return []
    }
    throw error
  }
}

function isProxyUnreachable(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'PROXY_UNREACHABLE'
}

async function callProxy<T>(call: Promise<T>): Promise<T> {
  try {
    return await call
  } catch (error) {
    if (isProxyUnreachable(error)) {
      throw new ApiError(proxyUnreachableResp.description, proxyUnreachableResp.status)
    }
    throw error
  }
}

@Route('proxies')
@Security('*')
@Response(badRequestResp.status, badRequestResp.description)
@Response(unauthorizedResp.status, unauthorizedResp.description)
@Tags('proxies')
@provide(ProxyController)
export class ProxyController extends XoController<XoProxy> {
  constructor(@inject(RestApi) restApi: RestApi) {
    super('proxy', restApi)
  }

  getAllCollectionObjects(): Promise<XoProxy[]> {
    return this.restApi.xoApp.getAllProxies()
  }
  getCollectionObject(id: XoProxy['id']): Promise<XoProxy> {
    return this.restApi.xoApp.getProxy(id)
  }

  /**
   * Returns all proxies that match the following privilege:
   * - resource: proxy, action: read
   *
   * @example fields "vmUuid,id,name"
   * @example filter "vmUuid?"
   * @example limit 42
   */
  @Example(proxyIds)
  @Example(partialProxies)
  @Extension('x-mcp-exposure', 'allow')
  @Get('')
  @Security('*', ['acl'])
  async getProxies(
    @Request() req: ExRequest,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<Unbrand<XoProxy>>> {
    const proxies = Object.values(await this.getObjects({ filter }))
    return this.sendObjects(proxies, req, {
      limit,
      privilege: { action: 'read', resource: 'proxy' },
    })
  }

  /**
   * Required privilege:
   * - resource: proxy, action: read
   *
   * @example id "e625ea0c-a876-405a-b838-109d762efe88"
   */
  @Example(proxy)
  @Extension('x-mcp-exposure', 'allow')
  @Get('{id}')
  @Middlewares(
    acl({
      resource: 'proxy',
      action: 'read',
      objectId: 'params.id',
      getObject: ({ restApi }) => restApi.xoApp.getProxy,
    })
  )
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  getProxy(@Path() id: string): Promise<Unbrand<XoProxy>> {
    return this.getObject(id as XoProxy['id'])
  }

  /**
   * Checks that the proxy can be reached
   *
   * Required privilege:
   * - resource: proxy, action: read
   *
   * @example id "e625ea0c-a876-405a-b838-109d762efe88"
   */
  @Example(proxyHealth)
  @Extension('x-mcp-exposure', 'allow')
  @Get('{id}/health')
  @Middlewares(
    acl({
      resource: 'proxy',
      action: 'read',
      objectId: 'params.id',
      getObject: ({ restApi }) => restApi.xoApp.getProxy,
    })
  )
  @SuccessResponse(200, 'OK')
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(internalServerErrorResp.status, internalServerErrorResp.description)
  @Response(proxyUnreachableResp.status, proxyUnreachableResp.description)
  async getProxyHealth(@Path() id: string): Promise<{ success: true }> {
    await callProxy(this.restApi.xoApp.checkProxyHealth(id as XoProxy['id']))

    return { success: true }
  }

  /**
   * Returns the state of the proxy appliance updater (e.g. `xoa-up-to-date`, or a state ending with `-upgrade-needed`)
   *
   * Before reading the state, sets the updater channel to the one expected by Xen Orchestra.
   * A successful result is cached for 60 seconds per proxy, errors are not cached.
   *
   * Required privilege:
   * - resource: proxy, action: read
   *
   * @example id "e625ea0c-a876-405a-b838-109d762efe88"
   */
  @Example(proxyApplianceUpdaterState)
  @Extension('x-mcp-exposure', 'allow')
  @Get('{id}/appliance_updater_state')
  @Middlewares(
    acl({
      resource: 'proxy',
      action: 'read',
      objectId: 'params.id',
      getObject: ({ restApi }) => restApi.xoApp.getProxy,
    })
  )
  @SuccessResponse(200, 'OK')
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(internalServerErrorResp.status, internalServerErrorResp.description)
  @Response(proxyUnreachableResp.status, proxyUnreachableResp.description)
  getProxyApplianceUpdaterState(@Path() id: string): ReturnType<XoApp['getProxyApplianceUpdaterState']> {
    return callProxy(this.restApi.xoApp.getProxyApplianceUpdaterState(id as XoProxy['id']))
  }

  /**
   * Upgrades the proxy appliance
   *
   * - `force` (default `false`): upgrade by rebooting the proxy VM instead of using the proxy API. Requires the proxy
   *   VM to be known by XO, otherwise the upgrade is refused with an `incorrect state` error. No privilege on the VM is
   *   checked: the `upgrade` action is enough to reboot it.
   * - `ignoreRunningJobs` (defaults to the value of `force`): when `false`, the upgrade is refused with an
   *   `incorrect state` error if backup jobs are running on the proxy.
   *
   * Required privilege:
   * - resource: proxy, action: upgrade
   *
   * @example id "e625ea0c-a876-405a-b838-109d762efe88"
   * @example body { "force": false, "ignoreRunningJobs": false }
   */
  @Example(taskLocation)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('{id}/actions/upgrade')
  @Middlewares([
    json(),
    acl({
      resource: 'proxy',
      action: 'upgrade',
      objectId: 'params.id',
      getObject: ({ restApi }) => restApi.xoApp.getProxy,
    }),
  ])
  @SuccessResponse(asynchronousActionResp.status, asynchronousActionResp.description)
  @Response(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(incorrectStateResp.status, incorrectStateResp.description)
  @Response(internalServerErrorResp.status, internalServerErrorResp.description)
  @Response(proxyUnreachableResp.status, proxyUnreachableResp.description)
  upgradeProxy(
    @Path() id: string,
    @Body()
    body?: {
      force?: boolean
      ignoreRunningJobs?: boolean
    },
    @Query() sync?: boolean
  ): CreateActionReturnType<void> {
    const proxyId = id as XoProxy['id']

    const action = async () => {
      if (body?.force) {
        const { vmUuid } = await this.getObject(proxyId)
        if (vmUuid === undefined || !this.restApi.xoApp.hasObject(vmUuid, 'VM')) {
          throw incorrectState({ actual: vmUuid, expected: 'known VM', object: proxyId, property: 'vmUuid' })
        }
      }

      await callProxy(this.restApi.xoApp.upgradeProxyAppliance(proxyId, body ?? {}))
    }

    return this.createAction<void>(action, {
      sync,
      statusCode: noContentResp.status,
      taskProperties: {
        name: 'upgrade proxy appliance',
        objectId: proxyId,
        params: body,
      },
    })
  }

  /**
   * Updates a proxy
   *
   * Set `address` or `vmUuid` to `null` to remove it. The proxy must keep at least one of them.
   *
   * Only an administrator can change `address` or `vmUuid`
   *
   * Required privileges:
   * - resource: proxy, action: update:name (if name is passed)
   *
   * @example id "e625ea0c-a876-405a-b838-109d762efe88"
   * @example body { "name": "My proxy" }
   */
  @Extension('x-mcp-exposure', 'confirm')
  @Patch('{id}')
  @Middlewares([
    json(),
    acl({
      resource: 'proxy',
      action: actionFromBody<'proxy'>('update:name'),
      objectId: 'params.id',
      getObject: ({ restApi }) => restApi.xoApp.getProxy,
    }),
  ])
  @SuccessResponse(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(resourceAlreadyExists.status, resourceAlreadyExists.description)
  @Response(invalidParametersResp.status, invalidParametersResp.description)
  @Response(internalServerErrorResp.status, internalServerErrorResp.description)
  async updateProxy(@Path() id: string, @Body() body: UpdateProxyRequestBody): Promise<void> {
    const user = this.restApi.getCurrentUser()
    if (user.permission !== 'admin' && (body.address !== undefined || body.vmUuid !== undefined)) {
      throw forbiddenOperation('update proxy', 'only an administrator can change address or vmUuid')
    }

    const proxyId = id as XoProxy['id']
    const { address, name } = body
    const vmUuid = body.vmUuid as XoVm['id'] | null | undefined

    if (typeof vmUuid === 'string') {
      this.restApi.getObject<XoVm>(vmUuid, 'VM')
    }

    await this.restApi.xoApp.updateProxy(proxyId, { address, name, vmUuid }, { requireAddressOrVm: true })
  }

  /**
   * Deletes a proxy
   *
   * Destroys the VM of the proxy, if it has one, with its disks and snapshots, then removes the proxy from Xen Orchestra.
   *
   * Required privileges:
   * - resource: proxy, action: delete
   * - resource: vm, action: delete (on the VM of the proxy, if it has one)
   *
   * @example id "e625ea0c-a876-405a-b838-109d762efe88"
   */
  @Extension('x-mcp-exposure', 'confirm')
  @Delete('{id}')
  @Middlewares(
    acl([
      {
        resource: 'proxy',
        action: 'delete',
        objectId: 'params.id',
        getObject: ({ restApi }) => restApi.xoApp.getProxy,
      },
      {
        resource: 'vm',
        action: 'delete',
        objects: ({ req, restApi }) => getProxyVms(restApi, req.params.id as XoProxy['id']),
      },
    ])
  )
  @SuccessResponse(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(internalServerErrorResp.status, internalServerErrorResp.description)
  async deleteProxy(@Path() id: string): Promise<void> {
    await this.restApi.xoApp.destroyProxy(id as XoProxy['id'])
  }
}
