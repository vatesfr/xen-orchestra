<template>
  <MenuItem
    v-tooltip="!action.restricted && (action.hint ?? false)"
    :restricted="action.restricted"
    :accent="action.accent"
    :icon="action.icon"
    :busy="action.busy"
    :disabled="action.disabled"
    :on-click="action.onClick"
  >
    {{ action.label }}
  </MenuItem>
</template>

<script lang="ts" setup>
import { useVdfQuarantine } from '@/modules/vdf/composables/vdf-quarantine.composable.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { computed } from 'vue'

const { vm } = defineProps<{
  vm: FrontXoVm
}>()

const { quarantineAction } = useVdfQuarantine(() => vm.$pool)

const action = computed(() => quarantineAction(vm))
</script>
