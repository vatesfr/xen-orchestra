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
  Put,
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
import { json, Request as ExRequest } from 'express'
import type { EditNetworkProps, XoAlarm, XoMessage, XoNetwork, XoTask } from '@vates/types'

import { AlarmService } from '../alarms/alarm.service.mjs'
import { escapeUnsafeComplexMatcher } from '../helpers/utils.helper.mjs'
import { genericAlarmsExample } from '../open-api/oa-examples/alarm.oa-example.mjs'
import { network, networkIds, partialNetworks } from '../open-api/oa-examples/network.oa-example.mjs'
import {
  asynchronousActionResp,
  badRequestResp,
  forbiddenOperationResp,
  internalServerErrorResp,
  invalidParameters as invalidParametersResp,
  noContentResp,
  notFoundResp,
  unauthorizedResp,
  type Unbrand,
} from '../open-api/common/response.common.mjs'
import { RestApi } from '../rest-api/rest-api.mjs'
import type { CreateActionReturnType } from '../abstract-classes/base-controller.mjs'
import type { SendObjects } from '../helpers/helper.type.mjs'
import { XapiXoController } from '../abstract-classes/xapi-xo-controller.mjs'
import { messageIds, partialMessages } from '../open-api/oa-examples/message.oa-example.mjs'
import { partialTasks, taskIds, taskLocation } from '../open-api/oa-examples/task.oa-example.mjs'
import { acl, actionsFromBody } from '../middlewares/acl.middleware.mjs'
import type { AuthenticatedRequest } from '../helpers/helper.type.mjs'

// MTU is changed by the change_mtu action, not a PATCH: its write replugs the network's PIFs and VIFs
type UpdateNetworkRequestBody = Omit<EditNetworkProps, 'MTU'>
type ChangeNetworkMtuRequestBody = Required<Pick<EditNetworkProps, 'MTU'>>

// tsoa coerces a boolean body field (bodyCoercion: true): "true" in any case, or an array holding it, is true.
// This runs before tsoa, so it must read the value the same way, or a string "true" would remove the other NBD
// purpose without the privilege that guards it
function readsAsTrue(value: unknown) {
  return String(value).toLowerCase() === 'true'
}

// the privileges a PATCH checks: update:<field> for each field in the body, and the other NBD
// purpose when one is set, since the XAPI side removes it (setNbdPurposes in
// @xen-orchestra/xapi/network.mjs): nbd: true removes insecure_nbd, insecureNbd: true removes nbd
export function updateNetworkActions({ req }: { req: AuthenticatedRequest }) {
  const actions = actionsFromBody<'network'>([
    'update:automatic',
    'update:defaultIsLocked',
    'update:insecureNbd',
    'update:name_description',
    'update:name_label',
    'update:nbd',
  ])({ req })
  const body: UpdateNetworkRequestBody = req.body
  if (readsAsTrue(body.insecureNbd)) {
    actions.push('update:nbd')
  }
  if (readsAsTrue(body.nbd)) {
    actions.push('update:insecureNbd')
  }
  return [...new Set(actions)]
}

@Route('networks')
@Security('*')
@Response(badRequestResp.status, badRequestResp.description)
@Response(unauthorizedResp.status, unauthorizedResp.description)
@Tags('networks')
@provide(NetworkController)
export class NetworkController extends XapiXoController<XoNetwork> {
  #alarmService: AlarmService
  constructor(@inject(RestApi) restApi: RestApi, @inject(AlarmService) alarmService: AlarmService) {
    super('network', restApi)
    this.#alarmService = alarmService
  }

  /**
   * Returns all networks that match the following privilege:
   * - resource: network, action: read
   *
   * @example fields "nbd,name_label,id"
   * @example filter "nbd?"
   * @example limit 42
   */
  @Example(networkIds)
  @Example(partialNetworks)
  @Extension('x-mcp-exposure', 'allow')
  @Get('')
  @Security('*', ['acl'])
  getNetworks(
    @Request() req: ExRequest,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<Unbrand<XoNetwork>>> {
    return this.sendObjects(Object.values(this.getObjects({ filter })), req, {
      limit,
      privilege: { action: 'read', resource: 'network' },
    })
  }

  /**
   * Required privilege:
   * - resource: network, action: read
   *
   * @example id "9fe12ca3-d75d-cfb0-492e-cfd2bc6c568f"
   */
  @Example(network)
  @Extension('x-mcp-exposure', 'allow')
  @Get('{id}')
  @Middlewares(acl({ resource: 'network', action: 'read', objectId: 'params.id' }))
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  getNetwork(@Path() id: string): Unbrand<XoNetwork> {
    return this.getObject(id as XoNetwork['id'])
  }

  /**
   * Partial update of a network: only the fields present in the body are modified.
   * To change the MTU, use `POST /networks/{id}/actions/change_mtu`.
   *
   * `nbd` and `insecureNbd` are mutually exclusive; setting one to `false` only removes that purpose.
   * `automatic` adds the network to new VMs automatically; `defaultIsLocked` blocks the traffic of
   * VIFs with no allowed IP.
   *
   * Required privilege per field provided in the body:
   * - resource: network, action: update:&lt;field&gt;
   * - and with `nbd: true`, also resource: network, action: update:insecureNbd (it removes the
   *   insecure NBD purpose); with `insecureNbd: true`, also action: update:nbd (it removes the NBD purpose)
   *
   * @example id "9fe12ca3-d75d-cfb0-492e-cfd2bc6c568f"
   * @example body { "name_label": "backups", "insecureNbd": true }
   */
  @Extension('x-mcp-exposure', 'confirm')
  @Patch('{id}')
  @Middlewares([
    json(),
    acl({
      resource: 'network',
      actions: updateNetworkActions,
      objectId: 'params.id',
    }),
  ])
  @SuccessResponse(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(invalidParametersResp.status, invalidParametersResp.description)
  @Response(internalServerErrorResp.status, internalServerErrorResp.description)
  async updateNetwork(@Path() id: string, @Body() body: UpdateNetworkRequestBody): Promise<void> {
    const network = this.getXapiObject(id as XoNetwork['id'])
    const { automatic, defaultIsLocked, insecureNbd, name_description, name_label, nbd } = body

    // forward only the declared fields: the ACL above checked their privileges and the NBD purpose each one removes
    await network.$xapi.network_edit(network.$ref, {
      automatic,
      defaultIsLocked,
      insecureNbd,
      name_description,
      name_label,
      nbd,
    })
  }

  /**
   * Change the MTU of a network.
   * It unplugs and replugs the network's PIFs and the VIFs of its running VMs: their traffic is briefly
   * interrupted. An MTU equal to the current one changes nothing.
   *
   * Required privilege:
   * - resource: network, action: update:MTU
   *
   * @example id "9fe12ca3-d75d-cfb0-492e-cfd2bc6c568f"
   * @example body { "MTU": 9000 }
   */
  @Example(taskLocation)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('{id}/actions/change_mtu')
  @Middlewares([json(), acl({ resource: 'network', action: 'update:MTU', objectId: 'params.id' })])
  @SuccessResponse(asynchronousActionResp.status, asynchronousActionResp.description)
  @Response(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(invalidParametersResp.status, invalidParametersResp.description)
  @Response(internalServerErrorResp.status, internalServerErrorResp.description)
  changeNetworkMtu(
    @Path() id: string,
    @Body() body: ChangeNetworkMtuRequestBody,
    @Query() sync?: boolean
  ): CreateActionReturnType<void> {
    const networkId = id as XoNetwork['id']
    const { MTU } = body
    const action = async () => {
      const network = this.getXapiObject(networkId)
      await network.$xapi.network_edit(network.$ref, { MTU })
    }

    return this.createAction<void>(action, {
      sync,
      statusCode: noContentResp.status,
      taskProperties: {
        name: 'change network MTU',
        objectId: networkId,
        params: { MTU },
      },
    })
  }

  /**
   * Required privilege:
   * - resource: network, action: delete
   *
   * @example id "9fe12ca3-d75d-cfb0-492e-cfd2bc6c568f"
   */
  @Extension('x-mcp-exposure', 'confirm')
  @Delete('{id}')
  @Middlewares(acl({ resource: 'network', action: 'delete', objectId: 'params.id' }))
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @SuccessResponse(noContentResp.status, noContentResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  async deleteNetwork(@Path() id: string): Promise<void> {
    const networkId = id as XoNetwork['id']
    await this.getXapiObject(networkId).$xapi.deleteNetwork(networkId)
  }

  /**
   * Returns all alarms that match the following privilege:
   * - resource: alarm, action: read
   *
   * @example id "9fe12ca3-d75d-cfb0-492e-cfd2bc6c568f"
   * @example fields "id,time"
   * @example filter "time:>1747053793"
   * @example limit 42
   */
  @Example(genericAlarmsExample)
  @Extension('x-mcp-exposure', 'allow')
  @Get('{id}/alarms')
  @Security('*', ['acl'])
  @Tags('alarms')
  @Response(notFoundResp.status, notFoundResp.description)
  getNetworkAlarms(
    @Request() req: ExRequest,
    @Path() id: string,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<Unbrand<XoAlarm>>> {
    const network = this.getObject(id as XoNetwork['id'])
    const alarms = this.#alarmService.getAlarms({
      filter: `${escapeUnsafeComplexMatcher(filter) ?? ''} object:uuid:${network.uuid}`,
    })

    return this.sendObjects(Object.values(alarms), req, {
      path: 'alarms',
      limit,
      privilege: { action: 'read', resource: 'alarm' },
    })
  }

  /**
   * Returns all messages that match the following privilege:
   * - resource: message, action: read
   *
   * @example id "9fe12ca3-d75d-cfb0-492e-cfd2bc6c568f"
   * @example fields "name,id,$object"
   * @example filter "name:VM_STARTED"
   * @example limit 42
   */
  @Example(messageIds)
  @Example(partialMessages)
  @Extension('x-mcp-exposure', 'allow')
  @Get('{id}/messages')
  @Security('*', ['acl'])
  @Tags('messages')
  @Response(notFoundResp.status, notFoundResp.description)
  getNetworkMessages(
    @Request() req: ExRequest,
    @Path() id: string,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<Unbrand<XoMessage>>> {
    const messages = this.getMessagesForObject(id as XoNetwork['id'], { filter })

    return this.sendObjects(Object.values(messages), req, {
      path: 'messages',
      limit,
      privilege: { action: 'read', resource: 'message' },
    })
  }

  /**
   * Returns all tasks that match the following privilege:
   * - resource: task, action: read
   *
   * @example id "9fe12ca3-d75d-cfb0-492e-cfd2bc6c568f"
   * @example fields "id,status,properties"
   * @example filter "status:failure"
   * @example limit 42
   */
  @Example(taskIds)
  @Example(partialTasks)
  @Extension('x-mcp-exposure', 'allow')
  @Get('{id}/tasks')
  @Security('*', ['acl'])
  @Tags('tasks')
  @Response(notFoundResp.status, notFoundResp.description)
  async getNetworkTasks(
    @Request() req: ExRequest,
    @Path() id: string,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<Unbrand<XoTask>>> {
    const tasks = await this.getTasksForObject(id as XoNetwork['id'], { filter })

    return this.sendObjects(Object.values(tasks), req, {
      path: 'tasks',
      limit,
      privilege: { action: 'read', resource: 'task' },
    })
  }

  /**
   * Required privilege:
   * - resource: network, action: update:tags
   *
   * @example id "9fe12ca3-d75d-cfb0-492e-cfd2bc6c568f"
   * @example tag "from-rest-api"
   */
  @Extension('x-mcp-exposure', 'confirm')
  @Put('{id}/tags/{tag}')
  @Middlewares(acl({ resource: 'network', action: 'update:tags', objectId: 'params.id' }))
  @SuccessResponse(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  async putNetworkTag(@Path() id: string, @Path() tag: string): Promise<void> {
    const network = this.getXapiObject(id as XoNetwork['id'])
    await network.$call('add_tags', tag)
  }

  /**
   * Required privilege:
   * - resource: network, action: update:tags
   *
   * @example id "9fe12ca3-d75d-cfb0-492e-cfd2bc6c568f"
   * @example tag "from-rest-api"
   */
  @Extension('x-mcp-exposure', 'confirm')
  @Delete('{id}/tags/{tag}')
  @Middlewares(acl({ resource: 'network', action: 'update:tags', objectId: 'params.id' }))
  @SuccessResponse(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  async deleteNetworkTag(@Path() id: string, @Path() tag: string): Promise<void> {
    const network = this.getXapiObject(id as XoNetwork['id'])
    await network.$call('remove_tags', tag)
  }
}
