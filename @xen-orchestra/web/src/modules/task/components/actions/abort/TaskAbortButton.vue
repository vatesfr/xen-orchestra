<template>
  <VtsActionButton
    :hint="abortAction.hint"
    variant="tertiary"
    accent="danger"
    :icon="abortAction.icon"
    :disabled="abortAction.disabled"
    :busy="abortAction.busy"
    :restricted="abortAction.restricted"
    @click="abortAction.onClick()"
  >
    {{ abortAction.label }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useXoTaskAbortActions } from '@/modules/task/composables/xo-task-abort-actions.composable.ts'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'

const { task } = defineProps<{
  task: FrontXoTask
}>()

const { abortAction } = useXoTaskAbortActions(() => task)
</script>
