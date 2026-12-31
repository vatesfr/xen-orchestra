<template>
  <MenuItem
    v-tooltip="isDisabled && copyVmErrorMessage"
    accent="neutral"
    :busy="isCopyingVm"
    :disabled="isDisabled"
    icon="action:duplicate"
    @click="copyVm({ detached: true })"
  >
    {{ t('action:copy') }}
  </MenuItem>
</template>

<script lang="ts" setup>
import { useVmCopyJob } from '@/jobs/vm-copy.job.ts'
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { vm } = defineProps<{
  vm: XenApiVm
}>()

const { t } = useI18n()

const {
  run: copyVm,
  canRun: canCopyVm,
  isRunning: isCopyingVm,
  errorMessage: copyVmErrorMessage,
} = useVmCopyJob(() => [vm])

const isDisabled = computed(() => !canCopyVm.value && !isCopyingVm.value)
</script>
