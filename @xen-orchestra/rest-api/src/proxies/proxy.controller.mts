import {
  Delete,
  Example,
  Extension,
  Get,
  Middlewares,
  Path,
  Query,
  Request,
  Response,
  Route,
  Security,
  SuccessResponse,
  Tags,
} from 'tsoa'
import { inject } from 'inversify'
import { provide } from 'inversify-binding-decorators'
import type { Request as ExRequest } from 'express'
import type { XoApp, XoProxy, XoVm } from '@vates/types'
import { noSuchObject } from 'xo-common/api-errors.js'

import { acl } from '../middlewares/acl.middleware.mjs'
import { ApiError } from '../helpers/error.helper.mjs'
import {
  badRequestResp,
  forbiddenOperationResp,
  internalServerErrorResp,
  noContentResp,
  notFoundResp,
  proxyUnreachableResp,
  unauthorizedResp,
  type Unbrand,
} from '../open-api/common/response.common.mjs'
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
