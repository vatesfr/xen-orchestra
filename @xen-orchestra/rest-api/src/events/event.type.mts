import type { Branded, XapiXoRecord } from '@vates/types'
import { KubernetesCollections } from '../kubernetes/kubernetes.event.mjs'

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

export type ListenerType = XoListenerType | 'ping'

export type CollectionEventType = 'add' | 'update' | 'remove'

export type EventType = CollectionEventType | 'ping'
