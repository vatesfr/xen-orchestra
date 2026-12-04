<template>
  <MenuItem
    v-tooltip="!canDisableSsh && disableSshErrorMessage"
    accent="neutral"
    :busy="isDisablingSsh"
    :disabled="!canDisableSsh"
    icon="action:disable"
    @click="disableSsh()"
  >
    {{ t('action:disable-ssh') }}
    <i class="em-dash-prefix">{{ t('auto-enable-if-xapi-goes-down') }}</i>
  </MenuItem>
</template>

<script lang="ts" setup>
import type { XenApiHost } from '@/libs/xen-api/xen-api.types.ts'
import { useHostDisableSshJob } from '@/modules/host/jobs/host-disable-ssh.job.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import { useActionModal } from '@core/composables/modals/use-action-modal.ts'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { useI18n } from 'vue-i18n'

const { host } = defineProps<{
  host: XenApiHost
}>()

const { t } = useI18n()

const { open: openActionModal } = useActionModal()

const {
  run,
  canRun: canDisableSsh,
  isRunning: isDisablingSsh,
  errorMessage: disableSshErrorMessage,
} = useHostDisableSshJob(() => host)

function disableSsh() {
  return openActionModal({
    props: {
      accent: 'info',
      action: 'disable-ssh',
      object: 'host',
      hostName: host.name_label,
      icon: 'status:info-picto',
    },
    events: {
      onConfirm: () => run({ detached: true }),
    },
  })
}
</script>
