<template>
  <TaskAbortButton :task />
  <TaskStopCleanupButton :task />
</template>

<script lang="ts" setup>
import TaskAbortButton from '@/modules/task/components/actions/abort/TaskAbortButton.vue'
import TaskStopCleanupButton from '@/modules/task/components/actions/stop-cleanup/TaskStopCleanupButton.vue'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'

const { task } = defineProps<{
  task: FrontXoTask
}>()
</script>
