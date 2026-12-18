<template>
  <VtsActionButton
    v-for="action of actions"
    :key="action.label"
    :hint="action.hint"
    variant="tertiary"
    accent="danger"
    :icon="action.icon"
    :disabled="action.disabled"
    :busy="action.busy"
    @click="action.onClick()"
  >
    {{ action.label }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useXoTaskAbortActions } from '@/modules/task/composables/xo-task-abort-actions.composable.ts'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { computed } from 'vue'

const { task } = defineProps<{
  task: FrontXoTask
}>()

const { abortAction, stopCleanupAction } = useXoTaskAbortActions(() => task)

const actions = computed(() => [abortAction.value, stopCleanupAction.value])
</script>
