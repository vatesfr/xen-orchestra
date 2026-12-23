<template>
  <VtsTaskListLevel class="vts-task-list" :tasks virtualized />
</template>

<script lang="ts" setup>
import VtsTaskListLevel from '@core/components/task/VtsTaskListLevel.vue'
import type { Task } from '@core/components/ui/task-item/UiTaskItem.vue'
import { type CollectionConfigFlags, useFlagRegistry } from '@core/packages/collection'
import { IK_TASK_LIST_CONTEXT } from '@core/utils/injection-keys.util.ts'
import { keepIfEqual } from '@core/utils/keep-if-equal.util.ts'
import { flattenTaskTree, hasSubtask } from '@core/utils/task.util.ts'
import { difference } from 'lodash-es'
import { computed, provide, type Ref, shallowRef, toRef, watch } from 'vue'

export type TaskListContext = {
  selectedTaskId: Readonly<Ref<string | undefined>>
  showEyeIcon: Readonly<Ref<boolean>>
  expandAll: Readonly<Ref<boolean>>
  unreadTaskIds: Readonly<Ref<ReadonlySet<string> | undefined>>
  flags: CollectionConfigFlags<'expanded' | 'searchCollapsed', Task['id']>
  select: (id: string) => void
}

const {
  tasks,
  selectedTaskId,
  showEyeIcon = false,
  autoCollapseCompleted = false,
  expandAll = false,
  unreadTaskIds,
} = defineProps<{
  tasks: Task[]
  selectedTaskId?: string
  showEyeIcon?: boolean
  autoCollapseCompleted?: boolean
  expandAll?: boolean
  unreadTaskIds?: ReadonlySet<string>
}>()

const emit = defineEmits<{
  select: [id: string]
}>()

const flags: TaskListContext['flags'] = {
  expanded: { ids: shallowRef<Task['id'][]>([]) },
  searchCollapsed: { ids: shallowRef<Task['id'][]>([]) },
}

const { toggleFlags } = useFlagRegistry(flags)

provide(IK_TASK_LIST_CONTEXT, {
  selectedTaskId: toRef(() => selectedTaskId),
  showEyeIcon: toRef(() => showEyeIcon),
  expandAll: toRef(() => expandAll),
  unreadTaskIds: toRef(() => unreadTaskIds),
  flags,
  select: id => emit('select', id),
})

const selectedTaskParentIds = computed((previousIds: string[] | undefined) => {
  const taskId = selectedTaskId

  const parentIds =
    taskId === undefined
      ? []
      : flattenTaskTree(tasks)
          .filter(task => hasSubtask(task, taskId))
          .map(task => task.id)

  return keepIfEqual(previousIds, parentIds)
})

// Expand the selected task's parents, in both states so they stay expanded once expandAll turns off.
// Watch the ids, not the tasks: tasks are rebuilt on every update, which would unfold them again.
// selectedTaskId is also a source so selecting another subtask of a manually collapsed parent unfolds it again
watch(
  [() => selectedTaskId, selectedTaskParentIds],
  ([, parentIds]) => {
    toggleFlags(parentIds, 'expanded', true)
    toggleFlags(parentIds, 'searchCollapsed', false)
  },
  { immediate: true }
)

// Collapse tasks once, when they complete, so a task expanded manually stays expanded
watch(
  () =>
    autoCollapseCompleted
      ? flattenTaskTree(tasks)
          .filter(task => task.end !== undefined)
          .map(task => task.id)
      : [],
  (completedTaskIds, previousCompletedTaskIds = []) =>
    toggleFlags(difference(completedTaskIds, previousCompletedTaskIds), 'expanded', false)
)
</script>

<style lang="postcss" scoped>
.vts-task-list {
  overflow-x: auto;
  overflow-y: hidden;
  padding-inline: 0.4rem 0.8rem;
}
</style>
