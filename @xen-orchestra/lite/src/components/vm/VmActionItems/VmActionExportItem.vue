<template>
  <MenuItem
    v-tooltip="!isExportable && t('vm-is-running')"
    accent="neutral"
    :disabled="isDisabled"
    icon="action:download"
    @click="openExportModal()"
  >
    {{ t('action:export-vm', 1) }}
  </MenuItem>
</template>

<script lang="ts" setup>
import { useVmExport } from '@/composables/vm-export.composable.ts'
import { areSomeVmOperationAllowed } from '@/libs/vm.ts'
import { VM_OPERATION } from '@/libs/xen-api/xen-api.enums.ts'
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import { useDisabled } from '@core/composables/disabled.composable.ts'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { vm } = defineProps<{
  vm: XenApiVm
}>()

const { t } = useI18n()

const isExportable = computed(() => areSomeVmOperationAllowed(vm, VM_OPERATION.EXPORT))

const isDisabled = useDisabled(() => !isExportable.value)

const { exportVms } = useVmExport()

const { open: openModal } = useOverlay({
  component: () => import('@/components/modals/VmExportModal.vue'),
  events: {
    onConfirm: compressionType => exportVms([vm.$ref], compressionType),
    onCancel: true,
  },
})

function openExportModal() {
  return openModal({ props: { count: 1 } })
}
</script>
