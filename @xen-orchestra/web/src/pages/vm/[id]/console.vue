<template>
  <VtsLayoutConsole>
    <VtsObjectOffHero v-if="vm.power_state === VM_POWER_STATE.HALTED" type="vm" />
    <VtsObjectOffHero v-else-if="vm.power_state === VM_POWER_STATE.PAUSED" type="paused-vm" />
    <VtsStateHero v-else-if="!isVmConsoleRunning" format="page" type="offline" size="large">
      {{ t('console-unavailable') }}
      <span v-if="vm.power_state === VM_POWER_STATE.SUSPENDED">{{ t('resume-vm') }}</span>
    </VtsStateHero>
    <VtsRemoteConsole
      v-else
      ref="console-element"
      :url
      :is-console-available="isConsoleAvailable"
      @clipboard="clipboardText = $event"
    />
    <template v-if="isVmConsoleRunning || isAdmin" #actions>
      <template v-if="isVmConsoleRunning">
        <VtsActionsConsole :send-ctrl-alt-del="sendCtrlAltDel" />
        <VtsDivider type="stretch" />
        <VtsClipboardConsole
          v-model="clipboardText"
          :is-console-connected="isConsoleConnected"
          :send-to-console="sendToConsole"
        />
        <VtsDivider v-if="isAdmin" type="stretch" />
      </template>
      <!-- also while the VM is halted: an ISO is usually inserted before starting the VM -->
      <BrowserMediaCdDriveCard v-if="isAdmin" :vm />
    </template>
  </VtsLayoutConsole>
</template>

<script lang="ts" setup>
import BrowserMediaCdDriveCard from '@/modules/browser-media/components/BrowserMediaCdDriveCard.vue'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { isVmOperationPending, isVmRunning } from '@/modules/vm/utils/xo-vm.util.ts'
import VtsActionsConsole from '@core/components/console/VtsActionsConsole.vue'
import VtsClipboardConsole from '@core/components/console/VtsClipboardConsole.vue'
import VtsLayoutConsole from '@core/components/console/VtsLayoutConsole.vue'
import VtsRemoteConsole from '@core/components/console/VtsRemoteConsole.vue'
import VtsDivider from '@core/components/divider/VtsDivider.vue'
import VtsObjectOffHero from '@core/components/object-off-hero/VtsObjectOffHero.vue'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import { useRemoteConsole } from '@core/composables/remote-console.composable.ts'
import { VM_OPERATIONS, VM_POWER_STATE } from '@vates/types'
import { computed, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  vm: FrontXoVm
}>()

const { t } = useI18n()
const { isAdmin } = useCurrentUserPrivileges()

const STOP_OPERATIONS = [
  VM_OPERATIONS.SHUTDOWN,
  VM_OPERATIONS.CLEAN_SHUTDOWN,
  VM_OPERATIONS.HARD_SHUTDOWN,
  VM_OPERATIONS.CLEAN_REBOOT,
  VM_OPERATIONS.HARD_REBOOT,
  VM_OPERATIONS.PAUSE,
  VM_OPERATIONS.SUSPEND,
]

const url = computed(() => new URL(`/api/consoles/${props.vm.id}`, window.location.origin.replace(/^http/, 'ws')))

const isVmConsoleRunning = computed(() => isVmRunning(props.vm) && props.vm.other.disable_pv_vnc !== '1')

const isConsoleAvailable = computed(() =>
  props.vm !== undefined ? !isVmOperationPending(props.vm, STOP_OPERATIONS) : false
)
const { clipboardText, isConsoleConnected, sendCtrlAltDel, sendToConsole } = useRemoteConsole(
  useTemplateRef('console-element')
)
</script>
