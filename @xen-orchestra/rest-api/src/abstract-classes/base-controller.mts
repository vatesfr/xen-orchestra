import { Controller, HttpStatusCodeLiteral } from 'tsoa'
import { createGzip } from 'node:zlib'
import { pipeline } from 'node:stream/promises'
import { Readable, type Transform } from 'node:stream'
import { Request } from 'express'
import { type AnyPrivilege, hasPrivilegeOn, type SupportedActions, type SupportedResource } from '@xen-orchestra/acl'
import type { VatesTask } from '@vates/types/lib/vates/task'
import type { XapiXoRecord, XoRecord, XoTask } from '@vates/types/xo'
import type { Xapi } from '@vates/types/lib/xen-orchestra/xapi'

import { makeMarkdownTable } from '../helpers/markdown.helper.mjs'
import { makeNdJsonStream } from '../helpers/stream.helper.mjs'
import { RestApi } from '../rest-api/rest-api.mjs'
import { makeObjectMapper } from '../helpers/object-wrapper.helper.mjs'
import type { MaybePromise, SendObjects, WithHref } from '../helpers/helper.type.mjs'
import type { Response as ExResponse } from 'express'
import { invalidParameters } from 'xo-common/api-errors.js'
import { BASE_URL, NDJSON_CONTENT_TYPE, safeParseComplexMatcher } from '../helpers/utils.helper.mjs'

const noop = () => {}

export type BaseControllerType<T extends XoRecord> = T extends XapiXoRecord
  ? T['type']
  : NonNullable<XoTask['properties']['objectType']>

export type CreateActionReturnType<CbType> = Promise<{ taskId: string } | CbType>

type TaskProperties<T extends XoRecord> = {
  name: string
  /** `undefined` for an action on the whole collection */
  objectId: T['id'] | undefined
  params?: unknown
  progress?: number
  /**
   * `<object-type>:<operation>` (e.g. `vdi:import`)
   */
  type?: string
  [key: string]: unknown
}

type RunTaskOptions = {
  /** Whether the task can be aborted: only set it if `cb` really stops when its `Task.abortSignal` is aborted. */
  abortable?: boolean
}

type CreateActionOptions<T extends XoRecord> = RunTaskOptions & {
  statusCode?: HttpStatusCodeLiteral
  sync?: boolean
  taskProperties: TaskProperties<T>
}

export abstract class BaseController<T extends XoRecord, IsSync extends boolean> extends Controller {
  abstract getObjects(): IsSync extends false ? Promise<Record<T['id'], T>> : Record<T['id'], T>
  abstract getObject(id: T['id']): IsSync extends false ? Promise<T> : T

  restApi: RestApi
  readonly type: BaseControllerType<T>

  constructor(type: BaseControllerType<T>, restApi: RestApi) {
    super()
    this.type = type
    this.restApi = restApi
  }

  async sendObjects<Resource extends SupportedResource, Objects extends XoRecord = T>(
    objects: Objects[],
    req: Request,
    opts?: {
      path?: string | ((obj: Objects) => string)
      privilege?: { action: SupportedActions<Resource>; resource: Resource }
      limit?: number
    }
  ): SendObjects<Objects> {
    const mapper = makeObjectMapper(req, opts?.path)
    const mappedObjects: (string | WithHref<Partial<Objects>>)[] = []

    const user = this.restApi.getCurrentUser()
    const userPrivileges = (
      opts?.privilege !== undefined && user.permission !== 'admin'
        ? await this.restApi.xoApp.getAclV2UserPrivileges(user.id)
        : []
    ) as AnyPrivilege[]

    let limit = opts?.limit ?? Infinity
    for (const object of objects) {
      if (limit === 0) {
        break
      }

      if (
        opts?.privilege !== undefined &&
        !hasPrivilegeOn({ user, userPrivileges, objects: object, ...opts.privilege })
      ) {
        continue
      }

      mappedObjects.push(mapper(object))
      limit--
    }

    if (req.query.ndjson === 'true' && req.query.markdown === 'true') {
      throw invalidParameters('Cannot use both ndjson and markdown output formats simultaneously')
    }

    if (req.query.ndjson === 'true') {
      const res = req.res as ExResponse
      res.setHeader('Content-Type', NDJSON_CONTENT_TYPE)

      const stream = Readable.from(makeNdJsonStream(mappedObjects))

      return stream
    } else if (req.query.markdown === 'true') {
      const res = req.res as ExResponse
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8')

      return Readable.from([makeMarkdownTable(mappedObjects)])
    } else {
      return mappedObjects as Awaited<SendObjects<Objects>>
    }
  }

  async getTasksForObject(
    id: T['id'],
    { filter, limit = Infinity }: { filter?: string; limit?: number } = {}
  ): Promise<Record<XoTask['id'], XoTask>> {
    const tasks: Record<XoTask['id'], XoTask> = {}
    const object = await Promise.resolve(this.getObject(id))

    const objectFilter = (task: XoTask) =>
      task.properties.objectId === object.id || task.properties.params?.id === object.id

    let userFilter: (task: XoTask) => boolean = () => true
    if (filter !== undefined) {
      userFilter = typeof filter === 'string' ? safeParseComplexMatcher(filter).createPredicate() : filter
    }

    for await (const task of this.restApi.tasks.list({ filter: objectFilter })) {
      if (limit === 0) {
        break
      }
      if (userFilter(task)) {
        tasks[task.id] = task
        limit--
      }
    }

    return tasks
  }

  runTask<CbType>(
    cb: (task: VatesTask) => MaybePromise<CbType>,
    { name, type, ...properties }: TaskProperties<T> & { type: string },
    { abortable }: RunTaskOptions = {}
  ) {
    const taskProperties = { ...properties, name: 'REST API: ' + name, objectType: this.type, type: `xo:${type}` }
    const task = this.restApi.tasks.create(taskProperties, { abortable })
    return { taskId: task.id, promise: task.run(() => cb(task)) }
  }

  /**
   * statusCode must represent the status code in case of a synchronous request. Default 200
   */
  createAction<CbType>(
    cb: (task: VatesTask) => MaybePromise<CbType>,
    opts: CreateActionOptions<T> & { sync: true }
  ): Promise<CbType>
  createAction<CbType>(
    cb: (task: VatesTask) => MaybePromise<CbType>,
    opts: CreateActionOptions<T> & { sync?: false }
  ): Promise<{ taskId: string }>
  // `sync` only known at runtime (e.g. from the query string)
  createAction<CbType>(
    cb: (task: VatesTask) => MaybePromise<CbType>,
    opts: CreateActionOptions<T>
  ): CreateActionReturnType<CbType>
  async createAction<CbType>(
    cb: (task: VatesTask) => MaybePromise<CbType>,
    { abortable, statusCode = 200, sync = false, taskProperties }: CreateActionOptions<T>
  ): CreateActionReturnType<CbType> {
    const { taskId, promise } = this.runTask(
      cb,
      { ...taskProperties, type: taskProperties.type ?? 'rest-api:action' },
      { abortable }
    )

    if (sync) {
      this.setStatus(statusCode)
      return promise
    } else {
      promise.catch(noop)
      const location = `${BASE_URL}/tasks/${taskId}`
      this.setStatus(202)
      this.setHeader('Location', location)
      this.setHeader('Content-Type', 'application/json')

      return { taskId }
    }
  }

  getXapi(maybeId: XapiXoRecord | XapiXoRecord['id']): Xapi {
    return this.restApi.xoApp.getXapi(maybeId)
  }

  maybeCompressResponse(req: Request, res: ExResponse): Transform | ExResponse {
    let transform: Transform | undefined

    const _acceptEncoding = req.headers['accept-encoding']
    const acceptEncoding: string[] | undefined = Array.isArray(_acceptEncoding)
      ? _acceptEncoding
      : _acceptEncoding?.split(',')
    if (
      acceptEncoding !== undefined &&
      acceptEncoding.some(encoding => {
        const value = encoding.split(';')[0].trim().toLowerCase()
        // support `x-gzip` as an alias for `gzip`
        // https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Encoding#gzip
        return value === 'gzip' || value === 'x-gzip'
      })
    ) {
      res.setHeader('Content-Encoding', 'gzip')
      transform = createGzip()
    }

    if (transform !== undefined) {
      pipeline(transform, res).catch(noop)
      return transform
    }

    return res
  }
}
