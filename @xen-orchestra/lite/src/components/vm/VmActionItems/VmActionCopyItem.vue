<template>
  <MenuItem
    v-tooltip="!isHalted && t('vm-is-running')"
    accent="neutral"
    :busy="isCloning"
    :disabled="!isHalted"
    icon="action:duplicate"
    @click="handleCopy"
  >
    {{ t('action:copy') }}
  </MenuItem>
</template>

<script lang="ts" setup>
import { isVmOperationPending } from '@/libs/vm.ts'
import { VM_OPERATION, VM_POWER_STATE } from '@/libs/xen-api/xen-api.enums.ts'
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { useXenApiStore } from '@/stores/xen-api.store.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { vm } = defineProps<{
  vm: XenApiVm
}>()

const { t } = useI18n()

const isHalted = computed(() => vm.power_state === VM_POWER_STATE.HALTED)

const isCloning = computed(() => isVmOperationPending(vm, VM_OPERATION.CLONE))

const handleCopy = async () => {
  await useXenApiStore()
    .getXapi()
    .vm.clone({ [vm.$ref]: `${vm.name_label} (COPY)` })
}
</script>
