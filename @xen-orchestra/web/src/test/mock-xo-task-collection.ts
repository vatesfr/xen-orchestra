import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { defineCollectionMock } from '@/test/define-collection-mock.ts'
import type { Task } from '@core/components/ui/task-item/UiTaskItem.vue'

// `lastDayTasks` holds the core tasks the task lists display, set apart from `tasks`
export const { state: taskCollectionMock, mock: mockXoTaskCollection } = defineCollectionMock(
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
    extra: ({ lastDayTasks }) => ({ lastDayTasks }),
  }
)
