<template>
  <MenuItem
    v-tooltip="!canSmartRebootHost && !isSmartRebootHostRestricted && smartRebootHostErrorMessage"
    accent="neutral"
    :disabled="!canSmartRebootHost"
    icon="action:smart-reboot"
    :busy="isSmartRebootingHost"
    :restricted="isSmartRebootHostRestricted"
    @click="smartRebootHost()"
  >
    {{ t('action:smart-reboot') }}
  </MenuItem>
</template>

<script lang="ts" setup>
import { useXoHostSmartRebootJob } from '@/modules/host/jobs/xo-host-smart-reboot.job.ts'
import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import { useActionModal } from '@core/composables/modals/use-action-modal.ts'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { useI18n } from 'vue-i18n'

const { host } = defineProps<{
  host: FrontXoHost
}>()

const { t } = useI18n()

const {
  run,
  canRun: canSmartRebootHost,
  isRunning: isSmartRebootingHost,
  errorMessage: smartRebootHostErrorMessage,
  isRestricted: isSmartRebootHostRestricted,
} = useXoHostSmartRebootJob(() => host)

const { open: openActionModal } = useActionModal()

function smartRebootHost() {
  return openActionModal({
    props: {
      accent: 'info',
      action: 'smart-reboot',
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
