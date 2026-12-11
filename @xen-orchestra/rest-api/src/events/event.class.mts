import pick from 'lodash/pick.js'
import isEqual from 'lodash/isEqual.js'
import { createLogger } from '@xen-orchestra/log'
import { EventEmitter } from 'node:events'
import { noSuchObject } from 'xo-common/api-errors.js'
import type { PassThrough } from 'node:stream'

import { Listener } from '../abstract-classes/listener.mjs'
import type { CollectionEventType, EventType, SubscriberId, UserPrivileges, XoListenerType } from './event.type.mjs'
import type { AnyXoJob, XoAlarm, XoAuthenticationToken, XoMessage, XoPlugin, XoRecord, XoUser } from '@vates/types'
import type { AlarmService } from '../alarms/alarm.service.mjs'
import type { BackupJobService } from '../backup-jobs/backup-job.service.mjs'
import { obfuscatePluginSecrets } from '../plugins/plugin.helper.mjs'

const log = createLogger('xo:rest-api:event-service')

export class Subscriber {
  #id: SubscriberId
  #manager: SubscriberManager
  #connection: PassThrough
  #isAlive: boolean
  #cleanupCallbacks: Set<() => void> = new Set()
  #userId: XoUser['id']
  privileges: UserPrivileges

  get id() {
    return this.#id
  }

  get isAlive() {
    return this.#isAlive
  }

  get connection() {
    return this.#connection
  }

  get userId() {
    return this.#userId
  }

  constructor(connection: PassThrough, manager: SubscriberManager, privileges: UserPrivileges) {
    this.#id = crypto.randomUUID() as SubscriberId

    connection.on('close', () => this.clear())

    manager.addSubscriber(this)

    this.#connection = connection
    this.#manager = manager
    this.#isAlive = true
    this.#userId = privileges.user.id
    this.privileges = privileges
  }

  #safeWrite(payload: string) {
    const ok = this.#connection.write(payload)

    if (!ok) {
      log.error(
        `Too much data in queue for the client ${this.id} (${Math.round(this.#connection.writableLength / 1024 / 1024)} MB). The connection is going to be destroyed`
      )
      this.clear()
    }
  }

  onClear(callback: () => void): () => void {
    this.#cleanupCallbacks.add(callback)
    return () => this.#cleanupCallbacks.delete(callback)
  }

  broadcast(event: EventType | 'init', data: object) {
    if (!this.#isAlive) {
      log.warn('broadcast called on a subscriber that is not alive, but still in memory! Force clear and do nothing')
      this.clear()
      return
    }

    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`

    this.#safeWrite(payload)
  }

  clear() {
    if (!this.#isAlive) {
      return
    }

    this.#isAlive = false
    this.#connection.destroy()
    this.#cleanupCallbacks.forEach(cb => cb())
    this.#cleanupCallbacks.clear()
    this.#manager.removeSubscriber(this.id)
  }
}

export class XoListener extends Listener<XoListenerType> {
  #alarmService?: AlarmService
  #backupJobService?: BackupJobService

  constructor(
    type: XoListenerType,
    eventEmitter: EventEmitter,
    opts: { alarmService?: AlarmService; backupJobService?: BackupJobService } = {}
  ) {
    super(eventEmitter, ['add', 'update', 'remove'], type)
    this.#alarmService = opts.alarmService
    this.#backupJobService = opts.backupJobService
  }

  async handleData<T extends Exclude<XoRecord, XoAlarm>>(
    { fields, event, subscriber }: { fields: '*' | string[]; subscriber: Subscriber; event: CollectionEventType },
    object: T | undefined,
    previousObj?: T
  ): Promise<(Partial<XoRecord> & { $subscription: XoListenerType; event: CollectionEventType }) | undefined> {
    let _object: Partial<XoRecord> | undefined = object
    let _prevObject: Partial<XoRecord> | undefined = previousObj

    if (this.type === 'alarm' || this.type === 'message') {
      const isAlarm = (object: T | undefined): object is Extract<T, { type: 'message' }> =>
        object !== undefined &&
        'type' in object &&
        object.type === 'message' &&
        // FIXME: remove the as XoMessage once the BaseXoLog is correctly typed
        this.#alarmService!.isAlarm(object as XoMessage)

      const objectIsAlarm = isAlarm(object)
      const prevObjectIsAlarm = isAlarm(previousObj)

      // If we are in an alarm listener and the objects are messages
      // we clean them to ensure they are not sent via the SSE
      // Same if we are in a message listener and the objects are alarms
      if (this.type === 'alarm') {
        _object = objectIsAlarm ? this.#alarmService!.parseAlarm(object) : undefined
        _prevObject = prevObjectIsAlarm ? this.#alarmService!.parseAlarm(previousObj) : undefined
      } else {
        _object = objectIsAlarm ? undefined : object
        _prevObject = prevObjectIsAlarm ? undefined : previousObj
      }
    } else if (this.type === 'backup-job') {
      // If we are in an backup job listener and the objects a simple jobs
      // we clean them to ensure they are not sent via the SSE
      // `as` assertions are safe here, as we check that we are on a Backup job listener (and then manage AnyXoJob objects)
      _object = object !== undefined && this.#backupJobService!.isBackupJob(object as AnyXoJob) ? object : undefined
      _prevObject =
        previousObj !== undefined && this.#backupJobService!.isBackupJob(previousObj as AnyXoJob)
          ? previousObj
          : undefined
    } else if (this.type === 'authentication_token') {
      // `as` assertion safe because we are in the `authentication_token` listener
      _object = (object as XoAuthenticationToken | undefined)?.user_id === subscriber.userId ? object : undefined
      _prevObject =
        (previousObj as XoAuthenticationToken | undefined)?.user_id === subscriber.userId ? previousObj : undefined
    } else if (this.type === 'plugin') {
      // `as` assertions safe because we are in the `plugin` listener
      _object = object === undefined ? undefined : obfuscatePluginSecrets(object as XoPlugin)
      _prevObject = previousObj === undefined ? undefined : obfuscatePluginSecrets(previousObj as XoPlugin)
    }

    if (_object === undefined && _prevObject === undefined) {
      return
    }

    // a user is always able to see his own authentication token. no privileges required
    const aclEvent =
      this.type === 'authentication_token'
        ? event
        : await this.getAclEvent({
            event,
            object: _object,
            previousObject: _prevObject,
            userId: subscriber.userId,
          })
    // If the user has no 'read' privileges for the changes, don't send the update
    if (aclEvent === undefined) {
      return
    }
    event = aclEvent

    if (fields !== '*') {
      if (_object !== undefined) {
        _object = pick(_object, fields)
      }
      if (_prevObject !== undefined) {
        _prevObject = pick(_prevObject, fields)
      }
    }

    if (event === 'update' && fields !== '*' && isEqual(_object, _prevObject)) {
      // if no changes from user perspective, don't send update
      return
    }

    // if _object === undefined, this means we are on a remove event, so _prevObject will not be undefined
    return { $subscription: this.type, event, ...(_object ?? _prevObject) }
  }
}

export class PingListener extends Listener {
  #intervalId: NodeJS.Timeout
  constructor() {
    super(new EventEmitter(), ['ping'])

    this.#intervalId = setInterval(() => {
      this.eventEmitter.emit('ping')
    }, 1000 * 30)
  }

  async handleData(): Promise<{ ping: number }> {
    return { ping: Date.now() }
  }

  clear(): void {
    clearInterval(this.#intervalId)
    super.clear()
  }
}

export class SubscriberManager {
  #subscribers: Map<string, Subscriber> = new Map()

  get subscribers() {
    return this.#subscribers
  }

  getSubscriber(id: SubscriberId) {
    const subscriber = this.#subscribers.get(id)
    if (subscriber === undefined) {
      throw noSuchObject(id, 'event')
    }

    return subscriber
  }

  addSubscriber(subscriber: Subscriber) {
    this.#subscribers.set(subscriber.id, subscriber)
  }

  removeSubscriber(id: string) {
    this.#subscribers.delete(id)
  }

  clear() {
    this.#subscribers.forEach(subscriber => subscriber.clear())
  }
}

export class ResyncScheduler {
  #fn: () => Promise<void>
  #isRunning = false
  #promise = Promise.resolve()
  #version = 0

  get version() {
    return this.#version
  }

  constructor(fn: () => Promise<void>) {
    this.#fn = fn
  }

  /**
   * runs `fn` one round at a time and one more if `schedule` is called during it
   */
  schedule(): Promise<void> {
    this.#version++
    if (!this.#isRunning) {
      this.#isRunning = true
      this.#promise = this.#run()
    }
    return this.#promise
  }

  async #run() {
    try {
      let version: number
      do {
        version = this.#version
        await this.#fn()
      } while (version !== this.#version)
    } finally {
      this.#isRunning = false
    }
  }
}
