<template>
  <VtsTreeList ref="list">
    <div v-if="topSpacerHeight > 0" aria-hidden="true" :style="{ height: `${topSpacerHeight}px` }" />
    <VtsTaskItem
      v-for="task of visibleTasksItems"
      :key="task.id"
      :task="task.source"
      :expanded="expandAll ? !task.flags.searchCollapsed : task.flags.expanded"
      @toggle="task.toggleFlag(expandAll ? 'searchCollapsed' : 'expanded')"
    />
    <div v-if="bottomSpacerHeight > 0" aria-hidden="true" :style="{ height: `${bottomSpacerHeight}px` }" />
  </VtsTreeList>
</template>

<script lang="ts" setup>
import VtsTaskItem from '@core/components/task/VtsTaskItem.vue'
import VtsTreeList from '@core/components/tree/VtsTreeList.vue'
import type { Task } from '@core/components/ui/task-item/UiTaskItem.vue'
import { useTaskListContext } from '@core/composables/task-list-context.composable.ts'
import { useVirtualItems } from '@core/composables/virtual-items.composable.ts'
import { useCollection } from '@core/packages/collection'
import { computed, useTemplateRef, watch } from 'vue'

const { tasks, virtualized = false } = defineProps<{
  tasks: Task[]
  virtualized?: boolean
}>()

const { expandAll, flags } = useTaskListContext()

// While expandAll is on, the tasks follow `searchCollapsed` instead of `expanded`, which keeps the state to restore
const { items: tasksItems, clearFlag } = useCollection(() => tasks, { flags })

const list = useTemplateRef('list')

const { startIndex, endIndex, topSpacerHeight, bottomSpacerHeight } = useVirtualItems(
  list,
  () => tasksItems.value.map(task => task.id),
  { enabled: virtualized }
)

const visibleTasksItems = computed(() => tasksItems.value.slice(startIndex.value, endIndex.value))

// Each expandAll starts with every task expanded
watch(expandAll, () => clearFlag('searchCollapsed'))
</script>
