<template>
  <VtsActionButton
    variant="tertiary"
    accent="brand"
    :disabled="!canRebootHost"
    icon="action:reboot"
    :busy="isRebootingHost"
    :restricted="isRebootHostRestricted"
    :hint="rebootHostErrorMessage"
    @click="rebootHost()"
  >
    {{ t('action:reboot') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useXoHostRebootJob } from '@/modules/host/jobs/xo-host-reboot.job.ts'
import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { useActionModal } from '@core/composables/modals/use-action-modal.ts'
import { useI18n } from 'vue-i18n'

const { host } = defineProps<{
  host: FrontXoHost
}>()

const { t } = useI18n()

const {
  run,
  canRun: canRebootHost,
  isRunning: isRebootingHost,
  errorMessage: rebootHostErrorMessage,
  isRestricted: isRebootHostRestricted,
} = useXoHostRebootJob(() => host, false)

const { open: openActionModal } = useActionModal()

function rebootHost() {
  return openActionModal({
    props: {
      accent: 'info',
      action: 'reboot',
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
