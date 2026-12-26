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
import { useXoHostRefusalModal } from '@/modules/host/composables/xo-host-refusal-modal.composable.ts'
import type { XoHostBypassParams } from '@/modules/host/jobs/xo-host-bypass-args.ts'
import { useXoHostRebootJob } from '@/modules/host/jobs/xo-host-reboot.job.ts'
import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { useActionModal } from '@core/composables/modals/use-action-modal.ts'
import { ref } from 'vue'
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
} = useXoHostRebootJob(() => host, false, {})

const bypassParams = ref<XoHostBypassParams>({})

const { run: runAnyway } = useXoHostRebootJob(() => host, false, bypassParams)

const { confirmRefusedAction } = useXoHostRefusalModal()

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
      onConfirm: () =>
        run({
          detached: true,
          onSuccess: refusal =>
            confirmRefusedAction(host, refusal, t('action:reboot-anyway'), params => {
              bypassParams.value = params
              runAnyway({ detached: true })
            }),
        }),
    },
  })
}
</script>
