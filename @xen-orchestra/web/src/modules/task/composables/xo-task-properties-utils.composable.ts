import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'

export function useXoTaskPropertiesUtils(rawTask: MaybeRefOrGetter<FrontXoTask | undefined>) {
  const task = toComputed(rawTask)

  const properties = computed(() => {
    const taskProperties = task.value?.properties

    if (!taskProperties) {
      return {}
    }

    // speed and bytesRead are shown as the (average) reading speed of the task
    const { method, name, type, objectId, progress, userId, speed, bytesRead, ...other } = taskProperties

    return {
      method,
      name,
      type,
      objectId,
      progress,
      userId,
      speed,
      bytesRead,
      other,
    }
  })

  return { properties }
}
