import {
  RUNNING_TASK_COUNT_DEBOUNCE_DELAY,
  useXoRunningTaskCount,
} from '@/modules/task/composables/xo-running-task-count.composable.ts'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { createTask } from '@/test/create-task.ts'
import { mockXoTaskCollection, taskCollectionMock } from '@/test/mock-xo-task-collection.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { nextTick } from 'vue'

mockXoTaskCollection()

const { tasks, areTasksReady, hasTaskFetchError } = taskCollectionMock

function mountRunningTaskCount() {
  return mountComposable(() => useXoRunningTaskCount()).wrapper.vm
}

function createTaskWithId(id: string, overrides: Partial<FrontXoTask> = {}) {
  return createTask({ id: id as FrontXoTask['id'], ...overrides })
}

beforeEach(() => {
  vi.useFakeTimers()
  taskCollectionMock.reset()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('pendingTaskCount', () => {
  it('counts the pending tasks only', () => {
    tasks.value = [
      createTaskWithId('running'),
      createTaskWithId('done', { status: 'success', end: 1 }),
      createTaskWithId('failed', { status: 'failure', end: 1 }),
    ]

    expect(mountRunningTaskCount().pendingTaskCount).toBe(1)
  })

  it('counts the API calls, which can last as long as the operation they run', () => {
    tasks.value = [createTaskWithId('backup', { properties: { name: 'API call: backupNg.runJob', type: 'api.call' } })]

    expect(mountRunningTaskCount().pendingTaskCount).toBe(1)
  })

  it('ignores the authentications', () => {
    tasks.value = [
      createTaskWithId('auth', {
        properties: { name: 'XO user authentication', type: 'xo:authentication:authenticateUser' },
      }),
    ]

    expect(mountRunningTaskCount().pendingTaskCount).toBe(0)
  })

  it('ignores a task that ends before the delay', async () => {
    const vm = mountRunningTaskCount()

    tasks.value = [createTaskWithId('short')]
    await nextTick()
    await vi.advanceTimersByTimeAsync(RUNNING_TASK_COUNT_DEBOUNCE_DELAY / 2)

    tasks.value = [createTaskWithId('short', { status: 'success', end: 1 })]
    await nextTick()
    await vi.advanceTimersByTimeAsync(RUNNING_TASK_COUNT_DEBOUNCE_DELAY)

    expect(vm.pendingTaskCount).toBe(0)
  })

  it('counts a new task once the delay is over', async () => {
    const vm = mountRunningTaskCount()

    tasks.value = [createTaskWithId('long')]
    await nextTick()

    expect(vm.pendingTaskCount).toBe(0)

    await vi.advanceTimersByTimeAsync(RUNNING_TASK_COUNT_DEBOUNCE_DELAY)

    expect(vm.pendingTaskCount).toBe(1)
  })
})

describe('isPendingTaskCountKnown', () => {
  it('is known once the tasks are loaded', () => {
    expect(mountRunningTaskCount().isPendingTaskCountKnown).toBe(true)
  })

  it('is unknown while the tasks are loading', () => {
    areTasksReady.value = false

    expect(mountRunningTaskCount().isPendingTaskCountKnown).toBe(false)
  })

  it('is unknown when the tasks could not be loaded', () => {
    hasTaskFetchError.value = true

    expect(mountRunningTaskCount().isPendingTaskCountKnown).toBe(false)
  })
})
