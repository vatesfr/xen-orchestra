import { useXoTaskCollection } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { refDebounced } from '@vueuse/core'
import { computed } from 'vue'

// Created for each authentication and removed on success: never a long-running task
const TRANSIENT_TASK_TYPES = new Set(['xo:authentication:authenticateUser'])

// Most API calls are tasks lasting a few milliseconds: the count only changes once stable, so it doesn't flicker
export const PENDING_TASK_COUNT_DEBOUNCE_DELAY = 1000

export function useXoPendingTaskCount() {
  const { tasks, areTasksReady, hasTaskFetchError } = useXoTaskCollection()

  const pendingTasks = computed(() =>
    tasks.value.filter(task => {
      if (task.status !== 'pending') {
        return false
      }

      return !TRANSIENT_TASK_TYPES.has(task.properties.type ?? '')
    })
  )

  const pendingTaskCount = refDebounced(
    computed(() => pendingTasks.value.length),
    PENDING_TASK_COUNT_DEBOUNCE_DELAY
  )

  const isPendingTaskCountKnown = computed(() => areTasksReady.value && !hasTaskFetchError.value)

  return { pendingTaskCount, isPendingTaskCountKnown }
}
