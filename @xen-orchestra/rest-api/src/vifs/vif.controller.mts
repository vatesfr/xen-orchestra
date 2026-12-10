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
import { json, type Request as ExRequest } from 'express'
import type {
  EditVifProps,
  Xapi,
  XenApiNetwork,
  XenApiVif,
  XenApiVm,
  XoAlarm,
  XoMessage,
  XoNetwork,
  XoTask,
  XoVif,
  XoVm,
} from '@vates/types'

import { SUPPORTED_ACTIONS_BY_RESOURCE, type SupportedActions } from '@xen-orchestra/acl'

import { acl, actionsFromBody } from '../middlewares/acl.middleware.mjs'
import { BASE_URL, escapeUnsafeComplexMatcher } from '../helpers/utils.helper.mjs'
import { provide } from 'inversify-binding-decorators'
import { RestApi } from '../rest-api/rest-api.mjs'
import {
  asynchronousActionResp,
  badRequestResp,
  createdResp,
  internalServerErrorResp,
  invalidParameters as invalidParametersResp,
  noContentResp,
  forbiddenOperationResp,
  notFoundResp,
  unauthorizedResp,
  type Unbrand,
} from '../open-api/common/response.common.mjs'
import type { SendObjects } from '../helpers/helper.type.mjs'
import { invalidParameters } from 'xo-common/api-errors.js'
import { XapiXoController } from '../abstract-classes/xapi-xo-controller.mjs'
import { partialVifs, vif, vifId, vifIds } from '../open-api/oa-examples/vif.oa-example.mjs'
import { genericAlarmsExample } from '../open-api/oa-examples/alarm.oa-example.mjs'
import { AlarmService } from '../alarms/alarm.service.mjs'
import { assertUnicastMacAddress } from '@xen-orchestra/xapi'
import { messageIds, partialMessages } from '../open-api/oa-examples/message.oa-example.mjs'
import { taskIds, partialTasks, taskLocation } from '../open-api/oa-examples/task.oa-example.mjs'
import type { CreateActionReturnType } from '../abstract-classes/base-controller.mjs'

type UnbrandedXoVif = Unbrand<XoVif>
type CreateVifParams = Parameters<Xapi['VIF_create']>
type CreateVifBody = Omit<CreateVifParams[0], 'network' | 'VM' | 'other_config' | 'qos_algorithm_params'> &
  CreateVifParams[1] & {
    networkId: string
    vmId: string
    other_config?: { [key: string]: string } //  "ethtool-tx" : "false"
    qos_algorithm_params?: { [key: string]: string } // "kbps": "1000"
  }

type UpdateVifRequestBody = Omit<EditVifProps, 'ipv4Allowed' | 'ipv6Allowed'> & {
  allowedIpv4Addresses?: EditVifProps['ipv4Allowed']
  allowedIpv6Addresses?: EditVifProps['ipv6Allowed']
  networkId?: string
}

const UPDATE_VIF_ACTIONS = Object.keys(SUPPORTED_ACTIONS_BY_RESOURCE.vif.update).map(
  k => `update:${k}` as SupportedActions<'vif'>
)
// moving a VIF to another network also clears its allowed IPs and resets its locking mode
const MOVE_VIF_ACTIONS: SupportedActions<'vif'>[] = [
  'update:allowedIpv4Addresses',
  'update:allowedIpv6Addresses',
  'update:lockingMode',
]

@Route('vifs')
@Security('*')
@Response(badRequestResp.status, badRequestResp.description)
@Response(unauthorizedResp.status, unauthorizedResp.description)
@Tags('vifs')
@provide(VifController)
export class VifController extends XapiXoController<XoVif> {
  #alarmService: AlarmService
  constructor(@inject(RestApi) restApi: RestApi, @inject(AlarmService) alarmService: AlarmService) {
    super('VIF', restApi)
    this.#alarmService = alarmService
  }

  #getNetworkInPool(networkId: string, poolId: XoVif['$pool']): XoNetwork {
    const network = this.restApi.getObject<XoNetwork>(networkId as XoNetwork['id'], 'network')

    if (network.$pool !== poolId) {
      throw invalidParameters(`the network ${networkId} does not belong to the pool ${poolId}`)
    }
    return network
  }

  /**
   * Returns all VIFs that match the following privilege:
   * - resource: vif, action: read
   *
   * @example fields "attached,id,device"
   * @example filter "attached?"
   * @example limit 42
   */
  @Example(vifIds)
  @Example(partialVifs)
  @Extension('x-mcp-exposure', 'allow')
  @Get('')
  @Security('*', ['acl'])
  getVifs(
    @Request() req: ExRequest,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<UnbrandedXoVif>> {
    return this.sendObjects(Object.values(this.getObjects({ filter })), req, {
      limit,
      privilege: { action: 'read', resource: 'vif' },
    })
  }

  /**
   * Required privilege:
   * - resource: vif, action: read
   *
   * @example id "f028c5d4-578a-332c-394e-087aaca32dd3"
   */
  @Example(vif)
  @Extension('x-mcp-exposure', 'allow')
  @Get('{id}')
  @Middlewares(acl({ resource: 'vif', action: 'read', objectId: 'params.id' }))
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  getVif(@Path() id: string): UnbrandedXoVif {
    return this.getObject(id as XoVif['id'])
  }

  /**
   * Partial update of a VIF: only the fields present in the body are modified, except when moving it to another network.
   * Setting the allowed IPs to a non-empty list switches the locking mode to `locked`.
   * `rateLimit` is expressed in kB/s (kilobytes per second).
   * Changing `networkId` moves the VIF to another network of the same pool, without changing its ID.
   * Unless provided in the body, its allowed IPs are then cleared and, without any allowed IP left,
   * its locking mode is reset to `network_default`.
   *
   * Required privilege per field provided in the body:
   * - resource: vif, action: update:&lt;field&gt;
   * - resource: vif, action: update:allowedIpv4Addresses, update:allowedIpv6Addresses and update:lockingMode (if a networkId is specified)
   * - resource: network, action: allow-vif (on the target network, if a networkId is specified)
   *
   * @example id "f028c5d4-578a-332c-394e-087aaca32dd3"
   * @example body { "lockingMode": "locked", "allowedIpv4Addresses": ["192.168.0.42"], "networkId": "9fe12ca3-d75d-cfb0-492e-cfd2bc6c568f", "rateLimit": 1000 }
   */
  @Extension('x-mcp-exposure', 'confirm')
  @Patch('{id}')
  @Middlewares([
    json(),
    acl([
      {
        resource: 'vif',
        actions: ({ req }) => {
          const actions = actionsFromBody(UPDATE_VIF_ACTIONS)({ req })
          return 'networkId' in req.body ? [...new Set([...actions, ...MOVE_VIF_ACTIONS])] : actions
        },
        objectId: 'params.id',
      },
      { resource: 'network', action: 'allow-vif', objectId: 'body.networkId' },
    ]),
  ])
  @SuccessResponse(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(invalidParametersResp.status, invalidParametersResp.description)
  @Response(internalServerErrorResp.status, internalServerErrorResp.description)
  async updateVif(@Path() id: string, @Body() body: UpdateVifRequestBody): Promise<void> {
    const vifId = id as XoVif['id']
    const { allowedIpv4Addresses, allowedIpv6Addresses, lockingMode, networkId, rateLimit, txChecksumming } = body

    // resolve first so a missing VIF 404s before any side effect
    const vif = this.getObject(vifId)
    if (Object.keys(body).length === 0) {
      return
    }

    const props: EditVifProps = {
      ipv4Allowed: allowedIpv4Addresses,
      ipv6Allowed: allowedIpv6Addresses,
      lockingMode,
      rateLimit,
      txChecksumming,
    }

    if (networkId !== undefined && networkId !== vif.$network) {
      return this.restApi.xoApp.moveVifToNetwork(vifId, this.#getNetworkInPool(networkId, vif.$pool), props)
    }

    // keep XO's IP-pool accounting in sync when the allowed IPs change
    if (allowedIpv4Addresses !== undefined || allowedIpv6Addresses !== undefined) {
      const oldIpAddresses = vif.allowedIpv4Addresses.concat(vif.allowedIpv6Addresses)
      const newIpAddresses = (allowedIpv4Addresses ?? vif.allowedIpv4Addresses).concat(
        allowedIpv6Addresses ?? vif.allowedIpv6Addresses
      )
      await this.restApi.xoApp.allocIpAddresses(
        vifId,
        newIpAddresses.filter(address => !oldIpAddresses.includes(address)),
        oldIpAddresses.filter(address => !newIpAddresses.includes(address))
      )
    }

    await this.getXapi(vifId).editVif(vifId, props)
  }

  /**
   * Returns all alarms that match the following privilege:
   * - resource: alarm, action: read
   *
   * @example id "f028c5d4-578a-332c-394e-087aaca32dd3"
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
  getVifAlarms(
    @Request() req: ExRequest,
    @Path() id: string,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<Unbrand<XoAlarm>>> {
    const vif = this.getObject(id as XoVif['id'])
    const alarms = this.#alarmService.getAlarms({
      filter: `${escapeUnsafeComplexMatcher(filter) ?? ''} object:uuid:${vif.uuid}`,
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
   * @example id "f028c5d4-578a-332c-394e-087aaca32dd3"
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
  getVifMessages(
    @Request() req: ExRequest,
    @Path() id: string,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<Unbrand<XoMessage>>> {
    const messages = this.getMessagesForObject(id as XoVif['id'], { filter })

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
   * @example id "f028c5d4-578a-332c-394e-087aaca32dd3"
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
  async getVifTasks(
    @Request() req: ExRequest,
    @Path() id: string,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<Unbrand<XoTask>>> {
    const tasks = await this.getTasksForObject(id as XoVif['id'], { filter })

    return this.sendObjects(Object.values(tasks), req, {
      path: 'tasks',
      limit,
      privilege: { action: 'read', resource: 'task' },
    })
  }

  /**
   * Required privilege:
   * - resource: vif, action: create
   *
   * @example body {
   *  "networkId": "6b6ca0f5-6611-0636-4b0a-1fb1c1e96414",
   *  "vmId": "613f541c-4bed-fc77-7ca8-2db6b68f079c",
   *  "other_config": {
   *    "ethtool-tx": "false"
   *   },
   *  "qos_algorithm_params": {
   *    "kbps": "42"
   *  },
   *  "qos_algorithm_type": "ratelimit"
   * }
   */
  @Example(vifId)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('')
  @Middlewares([json(), acl({ resource: 'vif', action: 'create', object: ({ req }) => req.body })])
  @SuccessResponse(createdResp.status, createdResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(internalServerErrorResp.status, internalServerErrorResp.description)
  @Response(invalidParametersResp.status, invalidParametersResp.description)
  async createVif(
    @Body()
    body: CreateVifBody
  ): Promise<{ id: Unbrand<XoVif>['id'] }> {
    const { MAC, vmId, networkId, ...rest } = body

    const vm = this.restApi.getObject<XoVm>(vmId as XoVm['id'], 'VM')
    const network = this.#getNetworkInPool(networkId, vm.$pool)

    const xapi = this.getXapi(vmId as XoVm['id'])
    const vifRef = await xapi.VIF_create(
      {
        ...rest,
        VM: vm._xapiRef as XenApiVm['$ref'],
        network: network._xapiRef as XenApiNetwork['$ref'],
      },
      {
        MAC,
      }
    )

    const xapiVif = await xapi.barrier<XenApiVif>(vifRef)
    return { id: xapiVif.uuid }
  }

  /**
   * Required privilege:
   * - resource: vif, action: delete
   *
   * @example id "6b6ca0f5-6611-0636-4b0a-1fb1c1e96414"
   */
  @Extension('x-mcp-exposure', 'confirm')
  @Delete('{id}')
  @SuccessResponse(noContentResp.status, noContentResp.description)
  @Middlewares(acl({ resource: 'vif', action: 'delete', objectId: 'params.id' }))
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(internalServerErrorResp.status, internalServerErrorResp.description)
  async destroyVif(@Path() id: string): Promise<void> {
    const xapi = this.getXapi(id as XoVif['id'])
    await xapi.deleteVif(id as XoVif['id'])
  }

  /**
   * Hotplug the VIF, dynamically attaching it to the running VM
   * Requires PV drivers to be installed on the VM
   *
   * Required privilege:
   * - resource: vif, action: connect
   *
   * @example id "f07ab729-c0e8-721c-45ec-f11276377030"
   */
  @Example(taskLocation)
  @Extension('x-mcp-exposure', 'confirm')
  @Middlewares(acl({ resource: 'vif', action: 'connect', objectId: 'params.id' }))
  @Post('{id}/actions/connect')
  @SuccessResponse(asynchronousActionResp.status, asynchronousActionResp.description)
  @Response(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(internalServerErrorResp.status, internalServerErrorResp.description)
  async connectVif(@Path() id: string, @Query() sync?: boolean): CreateActionReturnType<void> {
    const vifId = id as XoVif['id']

    const action = async () => {
      const xapi = this.getXapi(vifId)
      await xapi.connectVif(vifId)
    }

    return this.createAction<void>(action, {
      sync,
      statusCode: noContentResp.status,
      taskProperties: {
        name: 'connect VIF',
        objectId: vifId,
      },
    })
  }

  /**
   * Hot-unplug the VIF, dynamically detaching it from the running VM
   * Requires PV drivers to be installed on the VM
   *
   * Required privilege:
   * - resource: vif, action: disconnect
   *
   * @example id "f07ab729-c0e8-721c-45ec-f11276377030"
   */
  @Example(taskLocation)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('{id}/actions/disconnect')
  @Middlewares(acl({ resource: 'vif', action: 'disconnect', objectId: 'params.id' }))
  @SuccessResponse(asynchronousActionResp.status, asynchronousActionResp.description)
  @Response(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(internalServerErrorResp.status, internalServerErrorResp.description)
  async disconnectVif(@Path() id: string, @Query() sync?: boolean): CreateActionReturnType<void> {
    const vifId = id as XoVif['id']

    const action = async () => {
      const xapi = this.getXapi(vifId)
      await xapi.disconnectVif(vifId)
    }

    return this.createAction<void>(action, {
      sync,
      statusCode: noContentResp.status,
      taskProperties: {
        name: 'disconnect VIF',
        objectId: vifId,
      },
    })
  }

  /**
   * Change the MAC address of a VIF.
   * XAPI cannot modify a MAC address: the VIF is destroyed and recreated with the same settings,
   * which briefly cuts the VM connection on this interface.
   *
   * Required privileges:
   * - resource: vif, action: change-mac
   * - resource: network, action: allow-vif (on the VIF's network)
   *
   * @example id "f07ab729-c0e8-721c-45ec-f11276377030"
   * @example body { "MAC": "aa:bb:cc:dd:ee:ff" }
   */
  @Example(taskLocation)
  @Example(vifId)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('{id}/actions/change_mac')
  @Middlewares([
    json(),
    acl([
      { resource: 'vif', action: 'change-mac', objectId: 'params.id' },
      {
        resource: 'network',
        action: 'allow-vif',
        objectId: ({ req, restApi }) => restApi.getObject<XoVif>(req.params.id as XoVif['id'], 'VIF').$network,
      },
    ]),
  ])
  @SuccessResponse(asynchronousActionResp.status, asynchronousActionResp.description)
  @Response(200, 'Ok')
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(invalidParametersResp.status, invalidParametersResp.description)
  @Response(internalServerErrorResp.status, internalServerErrorResp.description)
  async changeVifMac(
    @Path() id: string,
    @Body() body: { MAC: string },
    @Query() sync?: boolean
  ): CreateActionReturnType<{ id: Unbrand<XoVif>['id'] }> {
    const vifId = id as XoVif['id']
    const { MAC } = body

    // validated before the task is created, to answer 422 instead of a failed task
    assertUnicastMacAddress(MAC)

    const action = async () => {
      const newVifId = (await this.restApi.xoApp.changeVifMac(vifId, MAC)) as Unbrand<XoVif>['id']

      if (sync) {
        this.setHeader('Location', `${BASE_URL}/vifs/${newVifId}`)
      }
      return { id: newVifId }
    }

    return this.createAction<{ id: Unbrand<XoVif>['id'] }>(action, {
      sync,
      taskProperties: {
        name: 'change VIF MAC',
        objectId: vifId,
        params: { MAC },
      },
    })
  }
}
