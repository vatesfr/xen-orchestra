import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { defineJobArg } from '@core/packages/job'

export const xoTaskArg = defineJobArg<FrontXoTask>({
  identify: (task?: FrontXoTask) => task?.id,
  toArray: false,
})
