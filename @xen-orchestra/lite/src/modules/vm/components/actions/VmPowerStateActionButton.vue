<template>
  <VtsActionButton
    variant="tertiary"
    accent="brand"
    :icon="action.icon"
    :busy="action.busy"
    :disabled="action.disabled"
    :hint="action.areGuestToolsMissing ? action.hint : undefined"
    @click="action.onClick()"
  >
    {{ action.label }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import type { VmPowerStateActionItem } from '@/modules/vm/composables/vm-power-state-actions.composable.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'

defineProps<{
  action: VmPowerStateActionItem
}>()
</script>
