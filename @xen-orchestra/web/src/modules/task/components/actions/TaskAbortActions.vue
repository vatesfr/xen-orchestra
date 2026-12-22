<template>
  <TaskAbortButton :task />
  <TaskStopCleanupButton v-if="isBackupRun(task)" :task />
</template>

<script lang="ts" setup>
import TaskAbortButton from '@/modules/task/components/actions/abort/TaskAbortButton.vue'
import TaskStopCleanupButton from '@/modules/task/components/actions/stop-cleanup/TaskStopCleanupButton.vue'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { isBackupRun } from '@/modules/task/utils/xo-task.util.ts'

const { task } = defineProps<{
  task: FrontXoTask
}>()
</script>
