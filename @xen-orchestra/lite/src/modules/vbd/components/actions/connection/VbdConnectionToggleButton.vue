<template>
  <VtsActionButton
    :hint="connectionAction.hint"
    variant="tertiary"
    accent="brand"
    :disabled="connectionAction.disabled"
    :icon="connectionAction.icon"
    :busy="connectionAction.busy"
    @click="connectionAction.onClick()"
  >
    {{ connectionAction.label }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import type { XenApiVbd, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { useVbdConnection } from '@/modules/vbd/composables/use-vbd-connection.composable.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'

const { vbd, vm } = defineProps<{
  vbd: XenApiVbd
  vm: XenApiVm
}>()

const { connectionAction } = useVbdConnection({ vbds: () => [vbd], vm: () => vm })
</script>
