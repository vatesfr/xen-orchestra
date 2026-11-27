import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { defineCollectionMock } from '@/test/define-collection-mock.ts'
import type { Task } from '@core/components/ui/task-item/UiTaskItem.vue'

const taskCollection = defineCollectionMock(
  () => import('@/modules/task/remote-resources/use-xo-task-collection.ts'),
  'useXoTaskCollection',
  {
    singular: 'Task',
    plural: 'Tasks',
    state: () => ({
      tasks: [] as FrontXoTask[],
      lastDayTasks: [] as Task[],
      areTasksReady: true,
      hasTaskFetchError: false,
    }),
    extra: ({ lastDayTasks, hasTaskFetchError }) => ({ lastDayTasks, hasTaskFetchError }),
  }
)

// Shared state of the mocked task collection: a test sets the tasks it needs. `lastDayTasks` holds the core tasks the
// task lists display, set apart from `tasks`
export const taskCollectionMock = taskCollection.state

// Replaces the module in every test of the file: call it at the top level of the test file
export const mockXoTaskCollection = taskCollection.mock
