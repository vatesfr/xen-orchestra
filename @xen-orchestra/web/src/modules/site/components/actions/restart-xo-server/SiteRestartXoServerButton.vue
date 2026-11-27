<template>
  <VtsActionButton
    :busy="isRestartingXoServer"
    :disabled="upgrade !== undefined"
    :hint
    accent="warning"
    icon="action:reboot"
    variant="tertiary"
    @click="openRestartXoServerModal()"
  >
    {{ t('action:restart-xo-server') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useXoaUpgrade } from '@/modules/appliance/composables/use-xoa-upgrade.composable.ts'
import { useXoaRestartXoServerJob } from '@/modules/appliance/jobs/xoa-restart-xo-server.job.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { useSseStore } from '@core/packages/remote-resource/sse.store.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const { run: restartXoServer, isRunning: isRestartingXoServer } = useXoaRestartXoServerJob()

const { setErrorSse } = useSseStore()

// the SSE subscriptions are lost with the restart: the page has to be reloaded
function showReloadBanner() {
  setErrorSse(new Error('xo-server restarted'))
}

const { upgrade } = useXoaUpgrade()

const hint = computed(() => {
  if (upgrade.value === undefined) {
    return undefined
  }

  return t('job:xoa-upgrade:in-progress')
})

const { open: openRestartXoServerModal } = useOverlay({
  component: () => import('@/modules/appliance/components/modal/RestartXoServerModal.vue'),
  events: {
    onConfirm: () => restartXoServer({ detached: true, onSuccess: () => showReloadBanner() }),
    onCancel: true,
  },
})
</script>
