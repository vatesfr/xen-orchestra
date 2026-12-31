<template>
  <VtsActionButton
    :hint="disconnectVbdsErrorMessage"
    variant="tertiary"
    accent="brand"
    :disabled="!canDisconnectVbds"
    icon="action:disconnect"
    :busy="isDisconnectingVbds"
    :restricted="isDisconnectVbdsRestricted"
    @click="disconnectVbds()"
  >
    {{ t('action:disconnect') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useVbdConnection } from '@/modules/vbd/composables/use-vbd-connection.composable.ts'
import type { FrontXoVbd } from '@/modules/vbd/remote-resources/use-xo-vbd-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { useI18n } from 'vue-i18n'

const { vbd, vm } = defineProps<{
  vbd: FrontXoVbd
  vm: FrontXoVm
}>()

const { t } = useI18n()

const {
  disconnectVbds,
  canDisconnectVbds,
  isDisconnectingVbds,
  disconnectVbdsErrorMessage,
  isDisconnectVbdsRestricted,
} = useVbdConnection({
  vbds: () => [vbd],
  vm: () => vm,
})
</script>
