<template>
  <VtsTreeItem :expanded :node-id="task.id" :has-children="hasSubTasks">
    <VtsTaskItemLabel :selected="isSelected" @toggle="emit('toggle')">
      <UiTaskItem
        :task
        :show-eye-icon
        :show-abort
        :show-unread
        :unread="isUnread"
        @select="id => select(id)"
        @abort="id => abort(id)"
      />
    </VtsTaskItemLabel>
    <template v-if="hasSubTasks" #sublist>
      <VtsTaskListLevel :tasks="subTasks" />
    </template>
  </VtsTreeItem>
</template>

<script lang="ts" setup>
import VtsTaskItemLabel from '@core/components/task/VtsTaskItemLabel.vue'
import VtsTaskListLevel from '@core/components/task/VtsTaskListLevel.vue'
import VtsTreeItem from '@core/components/tree/VtsTreeItem.vue'
import UiTaskItem, { type Task } from '@core/components/ui/task-item/UiTaskItem.vue'
import { useTaskListContext } from '@core/composables/task-list-context.composable.ts'
import { computed } from 'vue'

const { task } = defineProps<{
  task: Task
  expanded?: boolean
}>()

const emit = defineEmits<{
  toggle: []
}>()

const { selectedTaskId, showEyeIcon, showAbort, unreadTaskIds, select, abort } = useTaskListContext()

const subTasks = computed(() => task.subtasks ?? [])

const hasSubTasks = computed(() => subTasks.value.length > 0)

const isSelected = computed(() => selectedTaskId.value === task.id)

const showUnread = computed(() => unreadTaskIds.value !== undefined)

const isUnread = computed(() => unreadTaskIds.value?.has(task.id) ?? false)
</script>
