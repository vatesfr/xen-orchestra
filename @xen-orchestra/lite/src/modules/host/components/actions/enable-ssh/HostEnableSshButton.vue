<template>
  <MenuItem
    v-tooltip="!canEnableSsh && enableSshErrorMessage"
    accent="neutral"
    :busy="isEnablingSsh"
    :disabled="!canEnableSsh"
    icon="status:success-circle"
    @click="enableSsh()"
  >
    {{ t('action:enable-ssh') }}
  </MenuItem>
</template>

<script lang="ts" setup>
import type { XenApiHost } from '@/libs/xen-api/xen-api.types.ts'
import { useHostEnableSshJob } from '@/modules/host/jobs/host-enable-ssh.job.ts'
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
  canRun: canEnableSsh,
  isRunning: isEnablingSsh,
  errorMessage: enableSshErrorMessage,
} = useHostEnableSshJob(() => host)

function enableSsh() {
  return openActionModal({
    props: {
      accent: 'info',
      action: 'enable-ssh',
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
