<template>
  <VtsActionButton
    v-if="canDisplay"
    variant="tertiary"
    accent="brand"
    :disabled="!canReboot"
    icon="action:reboot"
    :busy="isRunning"
    :restricted="isRestricted"
    :hint="t('vm-tools-missing')"
    @click="openModal()"
  >
    {{ t('action:reboot') }}
  </VtsActionButton>
</template>

<script setup lang="ts">
import { useVmActionModal } from '@/modules/vm/composables/use-vm-action-modal.composable.ts'
import { useXo5VmRoute } from '@/modules/vm/composables/xo-vm-route-xo5.composable.ts'
import { useXoVmRebootJob } from '@/modules/vm/jobs/xo-vm-reboot.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { isVmAllowingOperation, isVmMissingGuestToolsFor } from '@/modules/vm/utils/xo-vm.util.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { useBlockedModal } from '@core/composables/modals/use-blocked-modal.ts'
import { VM_OPERATIONS } from '@vates/types'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { vm } = defineProps<{
  vm: FrontXoVm
}>()

const { t } = useI18n()

const { run: reboot, canRun, isRunning, isRestricted } = useXoVmRebootJob(() => [vm])
const { xo5VmAdvancedHref } = useXo5VmRoute(() => vm)

const canReboot = computed(() => !isVmMissingGuestToolsFor(vm, VM_OPERATIONS.CLEAN_REBOOT))

const canDisplay = computed(() => canRun.value || isVmAllowingOperation(vm, VM_OPERATIONS.CLEAN_REBOOT))

const { openVmActionModal } = useVmActionModal()

const { open: openBlockedModal } = useBlockedModal()

const openModal = () => {
  if (!canRun.value) {
    return openBlockedModal({
      props: { blockedOperation: 'clean_reboot', href: xo5VmAdvancedHref.value },
    })
  }

  return openVmActionModal('reboot', [vm], () => reboot({ detached: true }))
}
</script>
