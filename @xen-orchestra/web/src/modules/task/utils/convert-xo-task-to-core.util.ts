import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import type { Task } from '@core/components/ui/task-item/UiTaskItem.vue'

export type ConvertXoTaskToCoreOptions = {
  userName?: string
  to?: Task['to'] | ((task: FrontXoTask) => Task['to'])
  nameResolver?: (properties: FrontXoTask['properties']) => Pick<Task, 'nameParts' | 'object'>
}

function mapXoTaskToCoreTask(task: FrontXoTask, userName?: string, to?: Task['to']): Task {
  return {
    id: task.id,
    status: task.status === 'interrupted' ? 'failure' : task.status,
    name: task.properties.name ?? '',
    tag: task.properties.type,
    progress: typeof task.properties.progress === 'number' ? task.properties.progress : 0,
    userName,
    start: task.start,
    infos: task.infos,
    warnings: task.warnings,
    end: task.end,
    to,
  }
}

export function convertXoTaskToCore(task: FrontXoTask, options?: ConvertXoTaskToCoreOptions): Task {
  const to = typeof options?.to === 'function' ? options.to(task) : options?.to
  const coreTask = mapXoTaskToCoreTask(task, options?.userName, to)

  if (options?.nameResolver) {
    const { nameParts, object } = options.nameResolver(task.properties)

    if (nameParts !== undefined) {
      coreTask.nameParts = nameParts
    }

    if (object !== undefined) {
      coreTask.object = object
    }
  }

  coreTask.subtasks = task.tasks?.map(subtask => convertXoTaskToCore(subtask, options))

  return coreTask
}
