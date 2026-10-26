import groupBy from 'lodash/groupBy.js'
import isEqual from 'lodash/isEqual.js'
import xorWith from 'lodash/xorWith.js'
import { asyncEach } from '@vates/async-each'
import { createLogger } from '@xen-orchestra/log'
import { noSuchObject } from 'xo-common/api-errors.js'
import { PassThrough, pipeline } from 'node:stream'
import type { EventEmitter } from 'node:events'
import type { Response } from 'express'

import type { Listener } from '../abstract-classes/listener.mjs'
import { PingListener, ResyncScheduler, Subscriber, SubscriberManager, XoListener } from './event.class.mjs'
import type { ListenerType, SubscriberId, UserPrivileges, XoListenerType } from './event.type.mjs'
import { AlarmService } from '../alarms/alarm.service.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'
import { XAPI_TYPES, type XapiXoRecord, type XoUser } from '@vates/types'
import { BackupJobService } from '../backup-jobs/backup-job.service.mjs'
import { SUPPORTED_ACTIONS_BY_RESOURCE, type AnyPrivilege, type SupportedResource } from '@xen-orchestra/acl'
import { getListenerType } from '../helpers/rbac.helper.mjs'
import { KubernetesEventService } from '../kubernetes/kubernetes.event.mjs'

const log = createLogger('xo:rest-api:event-service')

const isReadPrivilege = ({ action }: AnyPrivilege) => action === 'read' || action === '*'

export class EventService {
  #alarmService: AlarmService
  #backupJobService: BackupJobService
  #restApi: RestApi
  #listeners: Map<string, Listener | Listener<XoListenerType>> = new Map()
  #subscriberManager = new SubscriberManager()
  #resyncScheduler = new ResyncScheduler(() => this.#resyncAll())

  constructor(restApi: RestApi) {
    process.on('SIGTERM', () => {
      log.debug(`SIGTERM received, close all SSE subscribers (nb: ${this.#subscriberManager.subscribers.size})`)
      this.#subscriberManager.clear()
      this.#listeners.forEach(l => l.clear())
      this.#listeners.clear()
    })

    this.#restApi = restApi
    this.#alarmService = restApi.ioc.get(AlarmService)
    this.#backupJobService = restApi.ioc.get(BackupJobService)

    this.#resyncOnChange<AnyPrivilege>('acl-privilege', privilege =>
      privilege !== undefined && isReadPrivilege(privilege) ? privilege : undefined
    )
    this.#resyncOnChange<{ userIds?: string[]; groupIds?: string[] }>('acl-role', role =>
      role !== undefined
        ? {
            userIds: role.userIds,
            groupIds: role.groupIds,
          }
        : undefined
    )
    this.#resyncOnChange<XoUser>('user', user =>
      user !== undefined ? { permission: user.permission, groups: user.groups } : undefined
    )
  }

  #resyncOnChange<T>(type: string, getFields: (object: T | undefined) => unknown) {
    for (const event of ['add', 'update', 'remove']) {
      this.#restApi.xoApp.getXoEventEmitterByType(type).on(event, (object?: T, previousObject?: T) => {
        if (!isEqual(getFields(object), getFields(previousObject))) {
          void this.#resyncScheduler.schedule()
        }
      })
    }
  }

  async #getUserPrivileges(userId: XoUser['id']): Promise<UserPrivileges> {
    const { xoApp } = this.#restApi
    const user = await xoApp.getUser(userId)
    const userPrivileges = user.permission === 'admin' ? [] : await xoApp.getAclV2UserPrivileges(userId)
    return { user, userPrivileges: userPrivileges as AnyPrivilege[] }
  }

  async #resyncAll() {
    const subscribersByUserId = groupBy([...this.#subscriberManager.subscribers.values()], 'userId')
    await asyncEach(Object.values(subscribersByUserId), async subscribers => {
      try {
        const current = await this.#getUserPrivileges(subscribers[0].userId)
        subscribers.forEach(subscriber => this.#resync(subscriber, current))
      } catch (error) {
        // can be ignored because a role deleted during the read triggers a new round
        if (noSuchObject.is(error, { type: 'role' })) {
          return
        }

        log.error('cannot resync the SSE connection after an RBAC change', { error })
        subscribers.forEach(subscriber => subscriber.clear())
      }
    })
  }

  #resync(subscriber: Subscriber, current: UserPrivileges) {
    const previous = subscriber.privileges
    let resources: SupportedResource[] = []
    // if the user permission changes (e.g. from admin to non-admin), all the resources must be considered changed
    if (current.user.permission !== previous.user.permission) {
      resources = Object.keys(SUPPORTED_ACTIONS_BY_RESOURCE) as SupportedResource[]
    } else {
      const privileges = xorWith(current.userPrivileges, previous.userPrivileges, isEqual)
      for (const privilege of privileges) {
        if (!isReadPrivilege(privilege)) {
          continue
        }
        resources.push(privilege.resource)
      }
    }

    for (const resource of new Set(resources)) {
      const type = getListenerType(resource)
      const listener = type === undefined ? undefined : this.#listeners.get(type)
      if (listener?.subscribers.has(subscriber.id)) {
        // TODO: send `add`/`remove` for the objects whose visibility changed instead of closing the
        // connection. Be careful of the impact on performance for big infra
        log.debug(`RBAC changed for the user ${subscriber.userId}, close the SSE connection ${subscriber.id}`)
        subscriber.clear()
        return
      }
    }

    subscriber.privileges = current
  }

  #getListener<Type extends ListenerType>(type: Type): Listener | Listener<XoListenerType> {
    if (this.#listeners.has(type)) {
      return this.#listeners.get(type)!
    }

    let listener: Listener<XoListenerType> | Listener
    if (type === 'ping') {
      listener = new PingListener()
    } else {
      const isBackupJob = type === 'backup-job'
      const isMessage = type === 'alarm' || type === 'message'

      let eventEmitter: EventEmitter
      if (type === 'task') {
        eventEmitter = this.#restApi.xoApp.tasks
      } else if (type === 'backup-log') {
        eventEmitter = this.#restApi.xoApp.backupLogsEe
      } else if (type === 'kubernetes-cluster' || type === 'kubernetes-node') {
        // TODO: Stand in for registerCollection in xo-server
        eventEmitter = this.#restApi.ioc.get(KubernetesEventService).emitterFor(type)
      } else if (XAPI_TYPES.includes(isMessage ? 'message' : type)) {
        // alarm is purely XO-related; it doesn't exist at the XAPI level.
        // alarm is a message with parsed values. So, in the case of an alarm listener, it listens for message collection.
        eventEmitter = this.#restApi.xoApp.objects.allIndexes.type.getEventEmitterByType(
          isMessage ? 'message' : (type as XapiXoRecord['type'])
        )
      } else {
        eventEmitter = this.#restApi.xoApp.getXoEventEmitterByType(isBackupJob ? 'job' : type)
      }

      listener = new XoListener(type, eventEmitter, {
        alarmService: isMessage ? this.#alarmService : undefined,
        backupJobService: isBackupJob ? this.#backupJobService : undefined,
      })
    }

    this.#listeners.set(type, listener)
    return listener
  }

  #tryRegisterSubscriber(res: Response, privileges: UserPrivileges, resyncVersion: number): Subscriber | undefined {
    // RBAC changed during the read, so privileges may be out of date
    if (resyncVersion !== this.#resyncScheduler.version) {
      return
    }

    const headers = new Headers({
      'Content-Type': 'text/event-stream',
      Connection: 'keep-alive',
      'Cache-Control': 'no-cache, no-transform',
    })
    res.setHeaders(headers)

    const maxRam = this.#restApi.xoApp.config.get<number>('rest-api.maxRamAllocatedPerSseClient')
    const connection = new PassThrough({
      highWaterMark: Math.round(1024 * 1024 * maxRam),
    })
    pipeline(connection, res, error => {
      if (error?.code !== 'ERR_STREAM_PREMATURE_CLOSE') {
        log.error(error)
      }
    })

    return new Subscriber(connection, this.#subscriberManager, privileges)
  }

  async createSseSubscriber(res: Response): Promise<SubscriberId> {
    const user = this.#restApi.getCurrentUser()
    let subscriber: Subscriber | undefined

    do {
      const resyncVersion = this.#resyncScheduler.version
      const privileges = await this.#getUserPrivileges(user.id)
      subscriber = this.#tryRegisterSubscriber(res, privileges, resyncVersion)
    } while (subscriber === undefined)

    subscriber.broadcast('init', { id: subscriber.id })

    this.addListenerFor(subscriber.id, { type: 'ping' })

    log.debug(`new SSE subscriber added: ${subscriber.id}`)
    log.debug(`nb subscriber: ${this.#subscriberManager.subscribers.size}`)

    return subscriber.id
  }

  addListenerFor(id: SubscriberId, { fields, type }: { fields?: '*' | string[]; type: ListenerType }) {
    const subscriber = this.#subscriberManager.getSubscriber(id)
    const listener = this.#getListener(type)

    listener.addSubscriber(subscriber, fields)
  }

  removeListenerFor(id: SubscriberId, type: ListenerType): void {
    const subscriber = this.#subscriberManager.getSubscriber(id)
    const listener = this.#getListener(type)

    listener.removeSubscriber(subscriber.id)
  }
}
