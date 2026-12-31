<template>
  <VtsStateHero v-if="isConsoleRestricted" format="page" type="no-data" size="large" class="state-hero">
    <span>{{ t('console-unavailable') }}</span>
    <span class="title typo-h1">{{ t('permission-required') }}</span>
    <span class="description typo-body-bold">{{ t('console-restricted-reason') }}</span>
  </VtsStateHero>
  <VtsStateHero v-else-if="!isVmConsoleRunning" format="page" type="offline" size="large" class="state-hero">
    <span>{{ t('console-offline') }}</span>
    <span class="title typo-h1">{{ t('vm-not-running') }}</span>
    <div class="description typo-body-bold">
      <span>{{ t('console-unavailable-reason', { type: 'virtual machine' }) }}</span>
      <span>{{ t('start-console', { type: 'VM' }) }}</span>
    </div>
  </VtsStateHero>
  <VtsLayoutConsole v-else>
    <VtsRemoteConsole
      ref="console-element"
      :url
      :is-console-available="isConsoleAvailable"
      @clipboard="clipboardText = $event"
    />
    <template #actions>
      <VtsActionsConsole :send-ctrl-alt-del="sendCtrlAltDel" />
      <VtsDivider type="stretch" />
      <VtsClipboardConsole
        v-model="clipboardText"
        :is-console-connected="isConsoleConnected"
        :send-to-console="sendToConsole"
      />
    </template>
  </VtsLayoutConsole>
</template>

<script lang="ts" setup>
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { type FrontXoVm, vmFields } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { isVmOperationPending } from '@/modules/vm/utils/xo-vm.util.ts'
import { BASE_URL } from '@/shared/utils/fetch.util.ts'
import VtsActionsConsole from '@core/components/console/VtsActionsConsole.vue'
import VtsClipboardConsole from '@core/components/console/VtsClipboardConsole.vue'
import VtsLayoutConsole from '@core/components/console/VtsLayoutConsole.vue'
import VtsRemoteConsole from '@core/components/console/VtsRemoteConsole.vue'
import VtsDivider from '@core/components/divider/VtsDivider.vue'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import { useRemoteConsole } from '@core/composables/remote-console.composable.ts'
import { VM_OPERATIONS } from '@vates/types'
import { computed, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  vm: FrontXoVm
}>()

const { t } = useI18n()

const STOP_OPERATIONS = [
  VM_OPERATIONS.SHUTDOWN,
  VM_OPERATIONS.CLEAN_SHUTDOWN,
  VM_OPERATIONS.HARD_SHUTDOWN,
  VM_OPERATIONS.CLEAN_REBOOT,
  VM_OPERATIONS.HARD_REBOOT,
  VM_OPERATIONS.PAUSE,
  VM_OPERATIONS.SUSPEND,
]

const url = computed(
  () => new URL(`${BASE_URL}/vms/${props.vm.id}/console`, window.location.origin.replace(/^http/, 'ws'))
)

const { cannot } = useCurrentUserPrivileges()

const isConsoleRestricted = computed(() =>
  cannot({ resource: 'vm', action: 'console', objects: props.vm, knownFields: vmFields })
)

const isVmConsoleRunning = computed(() => props.vm.power_state === 'Running' && props.vm.other.disable_pv_vnc !== '1')

const isConsoleAvailable = computed(() =>
  props.vm !== undefined ? !isVmOperationPending(props.vm, STOP_OPERATIONS) : false
)
const { clipboardText, isConsoleConnected, sendCtrlAltDel, sendToConsole } = useRemoteConsole(
  useTemplateRef('console-element')
)
</script>

<style scoped lang="postcss">
.state-hero {
  padding: 0.8rem;

  .title {
    color: var(--color-neutral-txt-primary);
  }

  .description {
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
    color: var(--color-neutral-txt-secondary);
  }
}
</style>
