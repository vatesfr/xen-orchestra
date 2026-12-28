import {
  Body,
  Delete,
  Deprecated,
  Example,
  Extension,
  Get,
  Middlewares,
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
import type { XenApiVdi, XoMessage, XoTask, XoVdi, XoAlarm, XoSr } from '@vates/types'
import { SUPPORTED_VDI_FORMAT } from '@vates/types'
import { acl } from '../middlewares/acl.middleware.mjs'
import { AlarmService } from '../alarms/alarm.service.mjs'
import { BASE_URL, escapeUnsafeComplexMatcher, getFileNameFromUrl } from '../helpers/utils.helper.mjs'
import { genericAlarmsExample } from '../open-api/oa-examples/alarm.oa-example.mjs'
import {
  asynchronousActionResp,
  badRequestResp,
  createdResp,
  forbiddenOperationResp,
  internalServerErrorResp,
  invalidParameters as invalidParametersResp,
  noContentResp,
  notFoundResp,
  notImplementedResp,
  unauthorizedResp,
  type Unbrand,
} from '../open-api/common/response.common.mjs'
import { partialSrs, sr, srId, srIds } from '../open-api/oa-examples/sr.oa-example.mjs'
import { vdiId } from '../open-api/oa-examples/vdi.oa-example.mjs'
import { RestApi } from '../rest-api/rest-api.mjs'
import type { SendObjects } from '../helpers/helper.type.mjs'
import { XapiXoController } from '../abstract-classes/xapi-xo-controller.mjs'
import { messageIds, partialMessages } from '../open-api/oa-examples/message.oa-example.mjs'
import { taskIds, partialTasks, taskLocation } from '../open-api/oa-examples/task.oa-example.mjs'
import type { CreateActionReturnType } from '../abstract-classes/base-controller.mjs'
import { SrService, type CreateSrBody, type ImportVdiFromUrlBody } from './sr.service.mjs'
import type { VatesTask } from '@vates/types/lib/vates/task'
import { invalidParameters } from 'xo-common/api-errors.js'
import { createLogger } from '@xen-orchestra/log'

const log = createLogger('xo:rest-api:sr-controller')

@Route('srs')
@Security('*')
@Response(badRequestResp.status, badRequestResp.description)
@Response(unauthorizedResp.status, unauthorizedResp.description)
@Tags('srs')
@provide(SrController)
export class SrController extends XapiXoController<XoSr> {
  #alarmService: AlarmService
  #srService: SrService
  constructor(
    @inject(RestApi) restApi: RestApi,
    @inject(AlarmService) alarmService: AlarmService,
    @inject(SrService) srService: SrService
  ) {
    super('SR', restApi)
    this.#alarmService = alarmService
    this.#srService = srService
  }

  /**
   * Returns all SRs that match the following privilege:
   * - resource: sr, action: read
   *
   * @example fields "uuid,name_label,allocationStrategy"
   * @example filter "allocationStrategy:thin"
   * @example limit 42
   */
  @Example(srIds)
  @Example(partialSrs)
  @Extension('x-mcp-exposure', 'allow')
  @Get('')
  @Security('*', ['acl'])
  getSrs(
    @Request() req: ExRequest,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<Unbrand<XoSr>>> {
    return this.sendObjects(Object.values(this.getObjects({ filter })), req, {
      limit,
      privilege: { action: 'read', resource: 'sr' },
    })
  }

  /**
   * Required privilege:
   * - resource: sr, action: read
   *
   * @example id "c4284e12-37c9-7967-b9e8-83ef229c3e03"
   */
  @Example(sr)
  @Extension('x-mcp-exposure', 'allow')
  @Get('{id}')
  @Middlewares(acl({ resource: 'sr', action: 'read', objectId: 'params.id' }))
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  getSr(@Path() id: string): Unbrand<XoSr> {
    return this.getObject(id as XoSr['id'])
  }

  /**
   * Create a storage repository (SR) on the given host.
   *
   * `device_config` is passed as-is to XAPI and its keys depend on `SR_type`
   * (e.g. nfs: `{ server, serverpath }`, smb: `{ server, username, password }`,
   * lvmoiscsi: `{ target, targetIQN, SCSIid }`).
   *
   * `shared` is computed from `SR_type`: network/SAN backed SRs are shared, local ones are not.
   *
   * XOSTOR (`SR_type: "linstor"`) creation is not supported yet: such requests fail with `501 Not Implemented`.
   *
   * Required privilege:
   * - resource: sr, action: create
   *
   * @example body { "hostId": "f8b8d2a5-7d40-a104-efc6-fb797b58f258", "name_label": "NFS store", "SR_type": "nfs", "device_config": { "server": "10.0.0.1", "serverpath": "/data" } }
   */
  @Example(srId)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('')
  @Middlewares([json(), acl({ resource: 'sr', action: 'create', object: ({ req }) => req.body })])
  @SuccessResponse(createdResp.status, createdResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(invalidParametersResp.status, invalidParametersResp.description)
  @Response(internalServerErrorResp.status, internalServerErrorResp.description)
  @Response(notImplementedResp.status, notImplementedResp.description)
  async createSr(@Body() body: CreateSrBody): Promise<{ id: string }> {
    const id = await this.#srService.create(body)
    this.setHeader('Location', `${BASE_URL}/srs/${id}`)
    return { id }
  }

  /**
   * Returns all alarms that match the following privilege:
   * - resource: alarm, action: read
   *
   * @example id "c4284e12-37c9-7967-b9e8-83ef229c3e03"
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
  getSrAlarms(
    @Request() req: ExRequest,
    @Path() id: string,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<Unbrand<XoAlarm>>> {
    const sr = this.getObject(id as XoSr['id'])
    const alarms = this.#alarmService.getAlarms({
      filter: `${escapeUnsafeComplexMatcher(filter) ?? ''} object:uuid:${sr.uuid}`,
    })

    return this.sendObjects(Object.values(alarms), req, {
      path: 'alarms',
      limit,
      privilege: { action: 'read', resource: 'alarm' },
    })
  }

  /**
   * Import an exported VDI
   *
   * Required privilege:
   * - resource: sr, action: import:vdi:upload
   *
   * @example id "c4284e12-37c9-7967-b9e8-83ef229c3e03"
   * @example name_label "VDI_foo_import"
   * @example name_description "VDI imported by the REST API"
   * @example format "vhd"
   */
  @Example(vdiId)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('{id}/vdis')
  @Middlewares(acl({ resource: 'sr', action: 'import:vdi:upload', objectId: 'params.id' }))
  @Tags('vdis')
  @SuccessResponse(createdResp.status, 'VDI imported')
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(invalidParametersResp.status, invalidParametersResp.description)
  async srImportVdi(
    @Request() req: ExRequest & { length?: number },
    @Path() id: string,
    @Query() name_label?: string,
    @Query() name_description?: string,
    @Deprecated() @Query() raw?: boolean,
    @Query() format?: SUPPORTED_VDI_FORMAT
  ): Promise<{ id: Unbrand<XoVdi>['id'] }> {
    const srId = id as XoSr['id']
    const fileSize = req.headers['content-length'] === undefined ? undefined : +req.headers['content-length']
    if (raw !== undefined && format !== undefined) {
      throw invalidParameters('`raw` is deprecated and cannot be used with `format`')
    }
    if (raw !== undefined) {
      log.warn('the query param `raw` is deprecated, use `format` instead')
    }

    const fn = async (task: VatesTask) => {
      const xapiSr = this.getXapiObject(srId)
      const xapi = xapiSr.$xapi
      const importFormat = format ?? (raw ? SUPPORTED_VDI_FORMAT.raw : SUPPORTED_VDI_FORMAT.vhd)
      if (fileSize !== undefined) {
        req.length = fileSize
      }

      const vdiRef = await xapi.SR_importVdi(xapiSr.$ref, req, {
        format: importFormat,
        name_label,
        name_description,
        // XAPI still writes the data and detaches the VDI after the upload. Only reach 100 once the import is done
        onProgress: progress => task.set('progress', Math.min(Math.round(progress * 100), 99)),
      })
      task.set('progress', 100)
      const vdiId = await xapi.getField<XenApiVdi, 'uuid'>('VDI', vdiRef, 'uuid')

      this.setHeader('Location', `${BASE_URL}/vdis/${vdiId}`)

      return { id: vdiId }
    }

    return this.runTask(fn, {
      name: 'import VDI from file',
      objectId: srId,
      type: 'vdi:import',
      params: {
        name_label,
        name_description,
        raw,
        format,
      },
      progress: 0,
      fileSize,
    }).promise
  }

  /**
   * Returns all messages that match the following privilege:
   * - resource: message, action: read
   *
   * @example id "c4284e12-37c9-7967-b9e8-83ef229c3e03"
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
  getSrMessages(
    @Request() req: ExRequest,
    @Path() id: string,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<Unbrand<XoMessage>>> {
    const messages = this.getMessagesForObject(id as XoSr['id'], { filter })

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
   * @example id "c4284e12-37c9-7967-b9e8-83ef229c3e03"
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
  async getSrTasks(
    @Request() req: ExRequest,
    @Path() id: string,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<Unbrand<XoTask>>> {
    const tasks = await this.getTasksForObject(id as XoSr['id'], { filter })
    return this.sendObjects(Object.values(tasks), req, {
      path: 'tasks',
      limit,
      privilege: { action: 'read', resource: 'task' },
    })
  }

  /**
   * Required privilege:
   * - resource: sr, action: update:tags
   *
   * @example id "c4284e12-37c9-7967-b9e8-83ef229c3e03"
   * @example tag "from-rest-api"
   */
  @Extension('x-mcp-exposure', 'confirm')
  @Put('{id}/tags/{tag}')
  @Middlewares(acl({ resource: 'sr', action: 'update:tags', objectId: 'params.id' }))
  @SuccessResponse(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  async putSrTag(@Path() id: string, @Path() tag: string): Promise<void> {
    const sr = this.getXapiObject(id as XoSr['id'])
    await this.checkTagsChange(id as XoSr['id'], { added: [tag] })
    await sr.$call('add_tags', tag)
  }

  /**
   * Required privilege:
   * - resource: sr, action: update:tags
   *
   * @example id "c4284e12-37c9-7967-b9e8-83ef229c3e03"
   * @example tag "from-rest-api"
   */
  @Extension('x-mcp-exposure', 'confirm')
  @Delete('{id}/tags/{tag}')
  @Middlewares(acl({ resource: 'sr', action: 'update:tags', objectId: 'params.id' }))
  @SuccessResponse(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  async deleteSrTag(@Path() id: string, @Path() tag: string): Promise<void> {
    const sr = this.getXapiObject(id as XoSr['id'])
    await this.checkTagsChange(id as XoSr['id'], { removed: [tag] })
    await sr.$call('remove_tags', tag)
  }

  /**
   * Required privilege:
   * - resource: sr, action: reclaim-space
   *
   * @example id "b61a5c92-700e-4966-a13b-00633f03eea8"
   */
  @Example(taskLocation)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('{id}/actions/reclaim_space')
  @Middlewares(acl({ resource: 'sr', action: 'reclaim-space', objectId: 'params.id' }))
  @SuccessResponse(asynchronousActionResp.status, asynchronousActionResp.description)
  @Response(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(invalidParametersResp.status, invalidParametersResp.description)
  @Response(internalServerErrorResp.status, internalServerErrorResp.description)
  async reclaimSpaceSr(@Path() id: string, @Query() sync?: boolean): CreateActionReturnType<void> {
    const srId = id as XoSr['id']
    const action = async () => {
      const sr = this.getXapiObject(srId)
      await sr.$xapi.SR_reclaimSpace(sr.$ref)
    }

    return this.createAction<void>(action, {
      sync,
      statusCode: noContentResp.status,
      taskProperties: {
        name: 'SR reclaim space',
        objectId: srId,
      },
    })
  }

  /**
   * Required privilege:
   * - resource: sr, action: scan
   *
   * @example id "b61a5c92-700e-4966-a13b-00633f03eea8"
   */
  @Example(taskLocation)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('{id}/actions/scan')
  @Middlewares(acl({ resource: 'sr', action: 'scan', objectId: 'params.id' }))
  @SuccessResponse(asynchronousActionResp.status, asynchronousActionResp.description)
  @Response(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(invalidParametersResp.status, invalidParametersResp.description)
  @Response(internalServerErrorResp.status, internalServerErrorResp.description)
  async scanSr(@Path() id: string, @Query() sync?: boolean): CreateActionReturnType<void> {
    const srId = id as XoSr['id']
    const action = async () => {
      const sr = this.getXapiObject(srId)
      await sr.$xapi.callAsync('SR.scan', sr.$ref)
    }

    return this.createAction<void>(action, {
      sync,
      statusCode: noContentResp.status,
      taskProperties: {
        name: 'SR scan',
        objectId: srId,
      },
    })
  }

  /**
   * Required privilege:
   * - resource: sr, action: forget
   *
   * @example id "c4284e12-37c9-7967-b9e8-83ef229c3e03"
   */
  @Example(taskLocation)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('{id}/actions/forget')
  @Middlewares(acl({ resource: 'sr', action: 'forget', objectId: 'params.id' }))
  @SuccessResponse(asynchronousActionResp.status, asynchronousActionResp.description)
  @Response(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(invalidParametersResp.status, invalidParametersResp.description)
  @Response(internalServerErrorResp.status, internalServerErrorResp.description)
  async forgetSr(@Path() id: string, @Query() sync?: boolean): CreateActionReturnType<void> {
    const srId = id as XoSr['id']
    const action = async () => {
      const xapiSr = this.getXapiObject(srId)
      await xapiSr.$xapi.forgetSr(srId)
    }

    return this.createAction<void>(action, {
      sync,
      statusCode: noContentResp.status,
      taskProperties: {
        name: 'forget sr',
        objectId: srId,
      },
    })
  }

  /**
   * Required privilege:
   * - resource: sr, action: delete
   *
   * @example id "c4284e12-37c9-7967-b9e8-83ef229c3e03"
   */
  @Extension('x-mcp-exposure', 'confirm')
  @Delete('{id}')
  @Middlewares(acl({ resource: 'sr', action: 'delete', objectId: 'params.id' }))
  @SuccessResponse(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  async deleteSr(@Path() id: string): Promise<void> {
    await this.#srService.delete(id as XoSr['id'])
  }

  /**
   * Import a VDI from a URL
   *
   * The XO server fetches the URL and streams its content straight to the SR, without storing it on the XO server.
   *
   * Requirements:
   *  - The URL must be reachable by the XO server.
   *  - The URL must use `http` or `https`.
   *  - The URL must not contain a username/password (`https://user:password@...`).
   *  - The remote server must send a `Content-Length` header.
   *
   * Only ISO SRs are supported for now.
   *
   * Warning: The XO server sends a GET request to the given URL, whatever its address. It can reach internal
   * services, and the response can then be read by exporting the imported VDI.
   *
   * Required privilege:
   * - resource: sr, action: import:vdi:url
   *
   * @example id "c4284e12-37c9-7967-b9e8-83ef229c3e03"
   * @example body { "url": "https://example.com/debian-13.iso", "name_label": "debian-13.iso", "name_description": "Debian 13 installer" }
   */
  @Example(vdiId)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('{id}/actions/import_vdi_from_url')
  @Middlewares([json(), acl({ resource: 'sr', action: 'import:vdi:url', objectId: 'params.id' })])
  @Tags('vdis')
  @SuccessResponse(asynchronousActionResp.status, asynchronousActionResp.description)
  @Response(createdResp.status, 'VDI imported')
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(invalidParametersResp.status, invalidParametersResp.description)
  @Response(internalServerErrorResp.status, internalServerErrorResp.description)
  @Response(502, 'The remote server is unreachable or failed to provide the file')
  async srImportVdiFromUrl(
    @Path() id: string,
    @Body() body: ImportVdiFromUrlBody,
    @Query() sync?: boolean
  ): CreateActionReturnType<{ id: Unbrand<XoVdi>['id'] }> {
    const srId = id as XoSr['id']
    // checked before creating the task, so that invalid parameters are rejected with a 422 even when not `sync`
    const url = this.#srService.validateImportVdiFromUrl(srId, body.url)

    const action = async (task: VatesTask) => {
      const vdiId = await this.#srService.importVdiFromUrl(srId, url, body, {
        onProgress: progress => task.set('progress', Math.min(Math.round(progress * 100), 99)),
      })
      task.set('progress', 100)

      if (sync) {
        this.setHeader('Location', `${BASE_URL}/vdis/${vdiId}`)
      }
      return { id: vdiId }
    }

    return this.createAction<{ id: XoVdi['id'] }>(action, {
      sync,
      statusCode: createdResp.status,
      taskProperties: {
        name: 'import VDI from URL',
        objectId: srId,
        // the full URL can contain secrets (e.g. `?token=…`) and tasks are readable with `task: read`,
        // only keep its origin and the name of the downloaded file
        params: { ...body, url: url.origin, fileName: getFileNameFromUrl(url) },
        progress: 0,
        type: 'vdi:import',
      },
    })
  }
}
