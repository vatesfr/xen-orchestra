<template>
  <VtsActionButton
    variant="tertiary"
    accent="brand"
    :disabled="!canShutdownHost"
    icon="action:shutdown"
    :busy="isShuttingDownHost"
    :restricted="isShutdownHostRestricted"
    :hint="shutdownHostErrorMessage"
    @click="shutdownHost()"
  >
    {{ t('action:shutdown') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useXoHostRefusalModal } from '@/modules/host/composables/xo-host-refusal-modal.composable.ts'
import type { XoHostBypassParams } from '@/modules/host/jobs/xo-host-bypass-args.ts'
import { useXoHostShutdownJob } from '@/modules/host/jobs/xo-host-shutdown.job.ts'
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
  canRun: canShutdownHost,
  isRunning: isShuttingDownHost,
  errorMessage: shutdownHostErrorMessage,
  isRestricted: isShutdownHostRestricted,
} = useXoHostShutdownJob(() => host, false, {})

const bypassParams = ref<XoHostBypassParams>({})

const { run: runAnyway } = useXoHostShutdownJob(() => host, false, bypassParams)

const { confirmRefusedAction } = useXoHostRefusalModal()

const { open: openActionModal } = useActionModal()

function shutdownHost() {
  return openActionModal({
    props: {
      accent: 'info',
      action: 'shutdown',
      object: 'host',
      hostName: host.name_label,
      icon: 'status:info-picto',
    },
    events: {
      onConfirm: () =>
        run({
          detached: true,
          onSuccess: refusal =>
            confirmRefusedAction(host, refusal, t('action:shutdown-anyway'), params => {
              bypassParams.value = params
              runAnyway({ detached: true })
            }),
        }),
    },
  })
}
</script>
