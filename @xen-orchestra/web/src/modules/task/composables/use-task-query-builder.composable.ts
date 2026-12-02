import type { Task } from '@core/components/ui/task-item/UiTaskItem.vue'
import type { QueryBuilderSchema } from '@core/packages/query-builder/types.ts'
import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import { useQueryBuilderFilter } from '@core/packages/query-builder/use-query-builder-filter.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { filterTaskTree, flattenTaskTree, getTaskLabel } from '@core/utils/task.util.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

type TaskFilterableData = Pick<Task, 'id' | 'status' | 'tag' | 'userName'> & { name: string }

export function useTaskQueryBuilder(
  id: string,
  tasksRaw: MaybeRefOrGetter<Task[]>,
  options?: Parameters<typeof useQueryBuilderFilter>[2]
) {
  const { t } = useI18n()

  const tasks = toComputed(tasksRaw)

  const filterableTasks = computed(() =>
    flattenTaskTree(tasks.value).map<TaskFilterableData>(task => ({
      id: task.id,
      name: getTaskLabel(task),
      status: task.status,
      tag: task.tag,
      userName: task.userName,
    }))
  )

  const { items: matchingTasks, filter, searchBindings } = useQueryBuilderFilter(id, filterableTasks, options)

  const items = computed(() => {
    const matchingTaskIds = new Set(matchingTasks.value.map(task => task.id))

    return filterTaskTree(tasks.value, task => matchingTaskIds.has(task.id))
  })

  const hasTaskTypes = computed(() => filterableTasks.value.some(task => task.tag !== undefined))

  const hasTaskUsers = computed(() => filterableTasks.value.some(task => task.userName !== undefined))

  const { tag, userName, ...staticSchema } = useQueryBuilderSchema<TaskFilterableData>({
    '': useStringSchema(t('any-property')),
    name: useStringSchema(t('name')),
    status: useStringSchema(t('status'), {
      pending: t('in-progress'),
      success: t('success'),
      failure: t('failure'),
    }),
    tag: useStringSchema(t('task-type')),
    userName: useStringSchema(t('user')),
  })

  const schema = computed<QueryBuilderSchema>(() => ({
    ...staticSchema,
    ...(hasTaskTypes.value && { tag }),
    ...(hasTaskUsers.value && { userName }),
  }))

  return { items, filter, searchBindings, schema }
}
