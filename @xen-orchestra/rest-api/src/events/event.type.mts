import type { Branded, XapiXoRecord, XoUser } from '@vates/types'
import type { AnyPrivilege } from '@xen-orchestra/acl'
import type { KubernetesCollections } from '../kubernetes/kubernetes.event.mjs'
import type { EventEmitter } from 'node:events'

export type SubscriberId = Branded<'Subscriber'>

export type XapiListenerType = XapiXoRecord['type']

export type NonXapiListenerType =
  | 'alarm'
  | 'task'
  | 'user'
  | 'group'
  | 'acl-privilege'
  | 'acl-role'
  | 'plugin'
  | 'proxy'
  | 'server'
  | 'backup-repository'
  | 'backup-job'
  | 'backup-archive'
  | 'schedule'
  | 'authentication_token'
  | 'backup-log'
  | KubernetesCollections

export type XoListenerType = XapiListenerType | NonXapiListenerType

export type XoCollection = EventEmitter & {
  get(): Promise<unknown[]>
  first(id: string): Promise<unknown>
}

/** a collection a feature of the REST API contributes, for `registerCollection` in xo-server */
export type CollectionRegistration = {
  type: XoListenerType
  collection: XoCollection
  start?: () => void
  stop?: () => void
}

export type ListenerType = XoListenerType | 'ping'

export type CollectionEventType = 'add' | 'update' | 'remove'

export type EventType = CollectionEventType | 'ping'

export type UserPrivileges = { user: XoUser; userPrivileges: AnyPrivilege[] }
