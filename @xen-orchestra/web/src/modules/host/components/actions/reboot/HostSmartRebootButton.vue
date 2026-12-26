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
import { useXoHostRefusalModal } from '@/modules/host/composables/xo-host-refusal-modal.composable.ts'
import type { XoHostBypassParams } from '@/modules/host/jobs/xo-host-bypass-args.ts'
import { useXoHostSmartRebootJob } from '@/modules/host/jobs/xo-host-smart-reboot.job.ts'
import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import { useActionModal } from '@core/composables/modals/use-action-modal.ts'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { ref } from 'vue'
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
} = useXoHostSmartRebootJob(() => host, {})

const bypassParams = ref<XoHostBypassParams>({})

const { run: runAnyway } = useXoHostSmartRebootJob(() => host, bypassParams)

const { confirmRefusedAction } = useXoHostRefusalModal()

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
