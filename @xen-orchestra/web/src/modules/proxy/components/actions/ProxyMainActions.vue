<template>
  <VtsActionButton
    v-for="{ action, variant } of buttons"
    :key="variant"
    :hint="action.hint"
    :variant
    accent="brand"
    :disabled="action.disabled"
    :icon="action.icon"
    :busy="action.busy"
    @click="action.onClick()"
  >
    {{ action.label }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useXoProxyActions } from '@/modules/proxy/composables/use-xo-proxy-actions.composable.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { computed } from 'vue'

const { proxy } = defineProps<{
  proxy: FrontXoProxy
}>()

const { editAction, upgradeAction, isUpgradeAvailable } = useXoProxyActions(() => proxy)

const buttons = computed(() => [
  { action: editAction.value, variant: 'secondary' as const },
  ...(isUpgradeAvailable.value ? [{ action: upgradeAction.value, variant: 'primary' as const }] : []),
])
</script>
