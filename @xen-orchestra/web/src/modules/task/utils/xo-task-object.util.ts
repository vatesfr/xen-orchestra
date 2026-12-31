import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { type IconName, objectIcon } from '@core/icons'

type TaskProperties = FrontXoTask['properties']

type TaskObjectType = NonNullable<TaskProperties['objectType']>

const UNKNOWN_OBJECT_ICONS: Partial<Record<TaskObjectType, IconName>> = {
  VM: objectIcon('vm', 'unknown'),
  host: objectIcon('host', 'unknown'),
  pool: objectIcon('pool', 'unknown'),
  SR: objectIcon('sr', 'unknown'),
  server: objectIcon('pool', 'unknown'),
}

function getBackupObjectType(type: TaskProperties['type']): 'VM' | 'SR' | undefined {
  return type === 'VM' || type === 'SR' ? type : undefined
}

export function getTaskObjectId({ objectId, id, type, params, method }: TaskProperties): string | undefined {
  if (typeof objectId === 'string') {
    return objectId
  }

  if (getBackupObjectType(type) !== undefined && typeof id === 'string') {
    return id
  }

  if (typeof params?.id === 'string') {
    return params.id
  }

  const namespacedId = method !== undefined ? params?.[method.split('.')[0]] : undefined

  return typeof namespacedId === 'string' ? namespacedId : undefined
}

export function getUnknownTaskObjectIcon({ objectType, type }: TaskProperties): IconName | undefined {
  const objectKind = objectType ?? getBackupObjectType(type)

  return objectKind !== undefined ? UNKNOWN_OBJECT_ICONS[objectKind] : undefined
}
