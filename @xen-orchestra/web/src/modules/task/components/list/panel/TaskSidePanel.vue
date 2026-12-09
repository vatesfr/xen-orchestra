<template>
  <VtsSidePanel :has-selection="!!task" @close="emit('close')">
    <template v-if="task && isRunningBackupRun" #actions>
      <TaskAbortActions :task />
    </template>
    <template v-if="task">
      <TaskQuickInfosCard :task :hide-reading-speed="hasReadSpeedChart" />
      <TaskReadSpeedCard v-if="hasReadSpeedChart" :task :samples="readSamples" />
      <TaskInfosCard v-if="task.infos" :task />
      <TaskWarningsCard v-if="task.warnings" :task />
      <TaskErrorsCard v-if="isError" :task />
      <TaskPropertiesCard v-if="properties.other && Object.keys(properties.other).length > 0" :task />
    </template>
  </VtsSidePanel>
</template>

<script setup lang="ts">
import TaskAbortActions from '@/modules/task/components/actions/TaskAbortActions.vue'
import TaskErrorsCard from '@/modules/task/components/list/panel/cards/TaskErrorsCard.vue'
import TaskInfosCard from '@/modules/task/components/list/panel/cards/TaskInfosCard.vue'
import TaskPropertiesCard from '@/modules/task/components/list/panel/cards/TaskPropertiesCard.vue'
import TaskQuickInfosCard from '@/modules/task/components/list/panel/cards/TaskQuickInfosCard.vue'
import TaskReadSpeedCard from '@/modules/task/components/list/panel/cards/TaskReadSpeedCard.vue'
import TaskWarningsCard from '@/modules/task/components/list/panel/cards/TaskWarningsCard.vue'
import { useXoTaskPropertiesUtils } from '@/modules/task/composables/xo-task-properties-utils.composable.ts'
import { useXoTasksUnread } from '@/modules/task/composables/xo-tasks-unread.composable.ts'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { getTaskReadSamples } from '@/modules/task/utils/task-read-history.util.ts'
import { isBackupRun } from '@/modules/task/utils/xo-task.util.ts'
import VtsSidePanel from '@core/components/panel/VtsSidePanel.vue'
import { computed } from 'vue'

const { task } = defineProps<{
  task?: FrontXoTask
}>()

const emit = defineEmits<{
  close: []
}>()

const { properties } = useXoTaskPropertiesUtils(() => task)

// bytes read from the sources of this task and its subtasks
const readSamples = computed(() => (task === undefined ? [] : getTaskReadSamples(task)))
// the chart replaces the reading speed of the quick infos
const hasReadSpeedChart = computed(() => readSamples.value.length > 1)

const { trackOpenedTask } = useXoTasksUnread()

trackOpenedTask(() => task?.id)

const isRunningBackupRun = computed(() => task !== undefined && isBackupRun(task) && task.status === 'pending')

const isError = computed(() => task && task.result && (task.status === 'failure' || task.status === 'interrupted'))
</script>
