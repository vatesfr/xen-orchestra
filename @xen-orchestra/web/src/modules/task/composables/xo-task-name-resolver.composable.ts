import { useXoHostCollection } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { getHostIcon } from '@/modules/host/utils/xo-host.util.ts'
import { useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useXoServerCollection } from '@/modules/server/remote-resources/use-xo-server-collection.ts'
import { useXoSrCollection } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { getTaskObjectId, getUnknownTaskObjectIcon } from '@/modules/task/utils/xo-task-object.util.ts'
import { useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { getVmIcon } from '@/modules/vm/utils/xo-vm.util.ts'
import type { Task, TaskObjectSegment } from '@core/components/ui/task-item/UiTaskItem.vue'
import type { XoHost, XoPool, XoServer, XoSr, XoVm } from '@vates/types'
import { useI18n } from 'vue-i18n'

export type TaskObject = TaskObjectSegment & { isUnknown?: boolean }

const UUID_REGEX = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g

export function useXoTaskNameResolver() {
  const { t } = useI18n()
  const { getVmById } = useXoVmCollection()
  const { getHostById } = useXoHostCollection()
  const { getPoolById } = useXoPoolCollection()
  const { getSrById } = useXoSrCollection()
  const { getServerById } = useXoServerCollection()

  function resolveUuid(uuid: string): TaskObjectSegment | undefined {
    const vm = getVmById(uuid as XoVm['id'])
    if (vm) {
      return { text: vm.name_label, icon: getVmIcon(vm), to: { name: '/vm/[id]/dashboard', params: { id: uuid } } }
    }

    const host = getHostById(uuid as XoHost['id'])
    if (host) {
      return {
        text: host.name_label,
        icon: getHostIcon(host),
        to: { name: '/host/[id]/dashboard', params: { id: uuid } },
      }
    }

    const pool = getPoolById(uuid as XoPool['id'])
    if (pool) {
      return { text: pool.name_label, icon: 'object:pool', to: { name: '/pool/[id]/dashboard', params: { id: uuid } } }
    }

    const sr = getSrById(uuid as XoSr['id'])
    if (sr) {
      return { text: sr.name_label, icon: 'object:sr', to: { name: '/sr/[id]/general', params: { id: uuid } } }
    }

    const server = getServerById(uuid as XoServer['id'])
    if (server) {
      return {
        text: server.label ?? server.host,
        icon: 'object:pool',
        to: server.poolId !== undefined ? { name: '/pool/[id]/dashboard', params: { id: server.poolId } } : undefined,
      }
    }

    return undefined
  }

  function resolveObject(properties: FrontXoTask['properties'], objectId: string | undefined): TaskObject | undefined {
    const object = objectId !== undefined ? resolveUuid(objectId) : undefined

    if (object !== undefined) {
      return object
    }

    if (typeof properties.poolName === 'string') {
      return { text: properties.poolName, icon: 'object:pool' }
    }

    if (typeof properties.name_label === 'string') {
      return { text: properties.name_label, icon: properties.type === 'SR' ? 'object:sr' : 'object:vm' }
    }

    const unknownIcon = objectId !== undefined ? getUnknownTaskObjectIcon(properties) : undefined

    return unknownIcon !== undefined ? { text: t('unknown'), icon: unknownIcon, isUnknown: true } : undefined
  }

  function resolveTaskObject(properties: FrontXoTask['properties']): TaskObject | undefined {
    return resolveObject(properties, getTaskObjectId(properties))
  }

  function resolveUuidsInName(name: string): TaskObjectSegment[] | undefined {
    const parts: TaskObjectSegment[] = []
    let lastIndex = 0

    for (const match of name.matchAll(UUID_REGEX)) {
      const resolved = resolveUuid(match[0])
      if (resolved === undefined) {
        continue
      }

      if (match.index > lastIndex) {
        parts.push({ text: name.slice(lastIndex, match.index) })
      }
      parts.push(resolved)
      lastIndex = match.index + match[0].length
    }

    // no object was resolved: let the caller fall back to the raw name
    if (parts.length === 0) {
      return undefined
    }

    if (lastIndex < name.length) {
      parts.push({ text: name.slice(lastIndex) })
    }

    return parts
  }

  function resolveTaskName(properties: FrontXoTask['properties']): Pick<Task, 'nameParts' | 'object'> {
    const { name } = properties

    if (!name) {
      return {}
    }

    const nameParts = resolveUuidsInName(name)
    const objectId = getTaskObjectId(properties)

    if (objectId !== undefined && name.includes(objectId)) {
      return { nameParts }
    }

    return { nameParts, object: resolveObject(properties, objectId) }
  }

  return { resolveTaskName, resolveTaskObject, resolveUuidsInName }
}
