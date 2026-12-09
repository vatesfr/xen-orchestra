<template>
  <MenuItem
    v-tooltip="!canDisableHost && !isDisableHostRestricted && disableHostErrorMessage"
    accent="neutral"
    :disabled="!canDisableHost"
    icon="action:disable"
    :busy="isDisablingHost"
    :restricted="isDisableHostRestricted"
    @click="openDisableHostModal()"
  >
    {{ t('action:disable') }}
  </MenuItem>
</template>

<script lang="ts" setup>
import { useXoHostDisableJob } from '@/modules/host/jobs/xo-host-disable.job.ts'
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
  run: disableHost,
  canRun: canDisableHost,
  isRunning: isDisablingHost,
  errorMessage: disableHostErrorMessage,
  isRestricted: isDisableHostRestricted,
} = useXoHostDisableJob(() => host, false)

const { open: openActionModal } = useActionModal()

function openDisableHostModal() {
  return openActionModal({
    props: {
      accent: 'info',
      action: 'disable',
      object: 'host',
      hostName: host.name_label,
      icon: 'status:info-picto',
    },
    events: {
      onConfirm: () => disableHost({ detached: true }),
    },
  })
}
</script>
