import { ipToHostname } from '@/libs/utils.ts'
import { createHostOperations } from '@/libs/xen-api/operations/host-operations.ts'
import { createNetworkOperations } from '@/libs/xen-api/operations/network-operations.ts'
import { createPbdOperations } from '@/libs/xen-api/operations/pbd-operations.ts'
import { createPifOperations } from '@/libs/xen-api/operations/pif-operations.ts'
import { createPoolOperations } from '@/libs/xen-api/operations/pool-operations.ts'
import { createSrOperations } from '@/libs/xen-api/operations/sr-operations.ts'
import { createVbdOperations } from '@/libs/xen-api/operations/vbd-operations.ts'
import { createVdiOperations } from '@/libs/xen-api/operations/vdi-operations.ts'
import { createVifOperations } from '@/libs/xen-api/operations/vif-operations.ts'
import { createVmOperations } from '@/libs/xen-api/operations/vm-operations.ts'
import { createVtpmOperations } from '@/libs/xen-api/operations/vtpm-operations.ts'
import { TASK_STATUS_TYPE } from '@/libs/xen-api/xen-api.enums.ts'
import type {
  ObjectType,
  ObjectTypeToRecord,
  RawXenApiRecord,
  XenApiEvent,
  XenApiHost,
  XenApiPool,
  XenApiRecordAddEvent,
  XenApiRecordAfterLoadEvent,
  XenApiRecordBeforeLoadEvent,
  XenApiRecordDelEvent,
  XenApiRecordEvent,
  XenApiRecordLoadErrorEvent,
  XenApiRecordModEvent,
  XenApiTask,
} from '@/libs/xen-api/xen-api.types.ts'
import { buildXoObject, getTaskResult, typeToRawType } from '@/libs/xen-api/xen-api.utils.ts'
import { noop } from '@vueuse/core'
import { JSONRPCClient } from 'json-rpc-2.0'

export default class XenApi {
  private client: JSONRPCClient
  private _sessionId: string | undefined
  private events = new Map<XenApiRecordEvent<any>, Set<(...args: any[]) => void>>()
  private fromToken: string | undefined
  private readonly _hostUrl: string

  constructor(hostUrl: string) {
    this._hostUrl = hostUrl
    this.client = new JSONRPCClient(async request => {
      const response = await fetch(`${this._hostUrl}/jsonrpc`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(request),
      })

      if (response.status === 200) {
        const json = await response.json()
        return this.client.receive(json)
      } else if (request.id !== undefined) {
        return Promise.reject(new Error(response.statusText))
      }
    })
  }

  async connectWithPassword(username: string, password: string) {
    this._sessionId = await this.request('session.login_with_password', [username, password])

    return this._sessionId
  }

  async connectWithSessionId(_sessionId: string) {
    try {
      this._sessionId = undefined

      await this.request('session.get_all_subject_identifiers', [_sessionId])

      this._sessionId = _sessionId

      return true
    } catch (error: any) {
      if (error?.message === 'SESSION_INVALID') {
        return false
      } else {
        throw error
      }
    }
  }

  async disconnect() {
    await this.call('session.logout')
    this._sessionId = undefined
    this.fromToken = undefined
  }

  private request<T>(method: string, args: unknown[] = []) {
    return this.client.request(method, args) as Promise<T>
  }

  call = <T>(method: string, args: unknown[] = []): Promise<T> => {
    return this.request(method, [this._sessionId, ...args])
  }

  callAsync = async <T>(
    method: string,
    args: unknown[] = [],
    { onProgress, signal }: { onProgress?: (progress: number) => void; signal?: AbortSignal } = {}
  ): Promise<T> => {
    signal?.throwIfAborted()

    const taskRef = await this.call<XenApiTask['$ref']>(`Async.${method}`, args)

    const cancelTask = () => this.call('task.cancel', [taskRef]).catch(noop)
    signal?.addEventListener('abort', cancelTask, { once: true })
    if (signal?.aborted) {
      cancelTask()
    }

    try {
      let task = await this.call<XenApiTask>('task.get_record', [taskRef])
      while (task.status === TASK_STATUS_TYPE.PENDING || task.status === TASK_STATUS_TYPE.CANCELLING) {
        onProgress?.(task.progress)
        await new Promise(resolve => setTimeout(resolve, 1e3))
        task = await this.call<XenApiTask>('task.get_record', [taskRef])
      }

      this.call('task.destroy', [taskRef]).catch(noop)

      return getTaskResult(task) as T
    } catch (error) {
      signal?.throwIfAborted()
      throw error
    } finally {
      signal?.removeEventListener('abort', cancelTask)
    }
  }

  async getResource(
    pathname: string,
    { abortSignal, host, query }: { abortSignal?: AbortSignal; host: XenApiHost; query: any }
  ) {
    const url = new URL('http://localhost')
    url.protocol = new URL(this._hostUrl).protocol
    url.hostname = ipToHostname(host.address)
    url.pathname = pathname
    url.search = new URLSearchParams({
      ...query,
      session_id: this._sessionId,
    }).toString()

    return fetch(url, { signal: abortSignal })
  }

  async loadRecords<Type extends ObjectType, XRecord extends ObjectTypeToRecord<Type>>(type: Type): Promise<XRecord[]> {
    this.emitEvent(`${type}.beforeLoad`)

    try {
      const result = await this.call<Record<XRecord['$ref'], RawXenApiRecord<XRecord>>>(
        `${typeToRawType(type)}.get_all_records`
      )

      const records = Object.entries(result).map(([opaqueRef, record]) =>
        buildXoObject(record as RawXenApiRecord<XRecord>, {
          opaqueRef: opaqueRef as XRecord['$ref'],
        })
      )

      this.emitEvent(`${type}.afterLoad`, records)

      return records
    } catch (e) {
      this.emitEvent(`${type}.loadError`, e)
      return []
    }
  }

  addEventListener<Type extends ObjectType, XRecord extends ObjectTypeToRecord<Type>>(
    event: XenApiRecordAfterLoadEvent<Type>,
    callback: (records: XRecord[]) => void
  ): void

  addEventListener<Type extends ObjectType>(event: XenApiRecordBeforeLoadEvent<Type>, callback: () => void): void

  addEventListener<Type extends ObjectType>(
    event: XenApiRecordLoadErrorEvent<Type>,
    callback: (error: Error) => void
  ): void

  addEventListener<Type extends ObjectType, XRecord extends ObjectTypeToRecord<Type>>(
    event: XenApiRecordAddEvent<Type> | XenApiRecordModEvent<Type>,
    callback: (record: XRecord) => void
  ): void

  addEventListener<Type extends ObjectType, XRecord extends ObjectTypeToRecord<Type>>(
    event: XenApiRecordDelEvent<Type>,
    callback: (opaqueRef: XRecord['$ref']) => void
  ): void

  addEventListener<Type extends ObjectType>(event: XenApiRecordEvent<Type>, callback: (...args: any[]) => void) {
    if (!this.events.has(event)) {
      this.events.set(event, new Set())
    }

    this.events.get(event)!.add(callback)
  }

  removeEventListener<Type extends ObjectType>(event: XenApiRecordBeforeLoadEvent<Type>, callback: () => void): void

  removeEventListener<Type extends ObjectType>(
    event: XenApiRecordLoadErrorEvent<Type>,
    callback: (error: Error) => void
  ): void

  removeEventListener<Type extends ObjectType, XRecord extends ObjectTypeToRecord<Type>>(
    event: XenApiRecordAfterLoadEvent<Type>,
    callback: (records: XRecord[]) => void
  ): void

  removeEventListener<Type extends ObjectType, XRecord extends ObjectTypeToRecord<Type>>(
    event: XenApiRecordAddEvent<any> | XenApiRecordModEvent<any>,
    callback: (record: XRecord) => void
  ): void

  removeEventListener<Type extends ObjectType, XRecord extends ObjectTypeToRecord<Type>>(
    event: XenApiRecordDelEvent<Type>,
    callback: (opaqueRef: XRecord['$ref']) => void
  ): void

  removeEventListener<Type extends ObjectType>(event: XenApiRecordEvent<Type>, callback: (value: any) => void) {
    this.events.get(event)?.delete(callback)
  }

  get listenedTypes() {
    const keys = new Set<ObjectType>()

    for (const event of this.events.keys()) {
      keys.add(event.split('.')[0] as ObjectType)
    }

    return Array.from(keys)
  }

  private emitEvent<Type extends ObjectType>(event: XenApiRecordEvent<Type>, ...args: any[]) {
    const callbacks = this.events.get(event)

    if (callbacks !== undefined) {
      callbacks.forEach(callback => {
        // eslint-disable-next-line n/no-callback-literal
        callback(...args)
      })
    }
  }

  private handleEvents(events: XenApiEvent[]) {
    events.forEach(({ class: cls, operation, ref, snapshot }) => {
      const eventName = `${cls}.${operation}` as XenApiRecordEvent<any>

      if (operation === 'add' || operation === 'mod') {
        this.emitEvent(eventName, buildXoObject(snapshot, { opaqueRef: ref }))
        return
      }

      if (operation === 'del') {
        this.emitEvent(eventName, ref)
      }
    })
  }

  async startWatching(poolRef: XenApiPool['$ref']) {
    this.fromToken = await this.call('event.inject', ['pool', poolRef])
    return this.watch()
  }

  private async watch(): Promise<void> {
    if (this.fromToken === undefined || this._sessionId === undefined) {
      return
    }

    await new Promise(resolve => setTimeout(resolve, 2000))

    if (this.listenedTypes.length === 0) {
      return this.watch()
    }

    const result: {
      token: string
      events: XenApiEvent[]
    } = await this.call('event.from', [this.listenedTypes, this.fromToken, 5.001])

    this.fromToken = result.token

    this.handleEvents(result.events)

    return this.watch()
  }

  // Get field directly from xapi
  getField<T>(type: string, ref: string, field: string): Promise<T> {
    return this.call<T>(`${type}.get_${field}`, [ref])
  }

  get hostUrl(): string {
    return this._hostUrl
  }

  get sessionId() {
    return this._sessionId
  }

  get pif() {
    return createPifOperations(this)
  }

  get vm() {
    return createVmOperations(this)
  }

  get vif() {
    return createVifOperations(this)
  }

  get vdi() {
    return createVdiOperations(this)
  }

  get vbd() {
    return createVbdOperations(this)
  }

  get pbd() {
    return createPbdOperations(this)
  }

  get sr() {
    return createSrOperations(this)
  }

  get vtpm() {
    return createVtpmOperations(this)
  }

  get network() {
    return createNetworkOperations(this)
  }

  get host() {
    return createHostOperations(this)
  }

  get pool() {
    return createPoolOperations(this)
  }
}
