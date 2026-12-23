<template>
  <VtsActionButton
    :hint="stopCleanupAction.hint"
    variant="tertiary"
    accent="danger"
    :icon="stopCleanupAction.icon"
    :disabled="stopCleanupAction.disabled"
    :busy="stopCleanupAction.busy"
    :restricted="stopCleanupAction.restricted"
    @click="stopCleanupAction.onClick()"
  >
    {{ stopCleanupAction.label }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useXoTaskAbortActions } from '@/modules/task/composables/xo-task-abort-actions.composable.ts'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'

const { task } = defineProps<{
  task: FrontXoTask
}>()

const { stopCleanupAction } = useXoTaskAbortActions(() => task)
</script>
