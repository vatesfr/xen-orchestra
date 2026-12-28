<template>
  <VtsActionButton
    :busy="isRestartingXoServer"
    :disabled="isUpgrading"
    :hint="upgradeInProgressMessage"
    accent="warning"
    icon="action:reboot"
    variant="tertiary"
    @click="openXoServerRestartModal()"
  >
    {{ t('action:restart-xo-server') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useXoServerRestart } from '@/modules/appliance/composables/use-xo-server-restart.composable.ts'
import { useXoaUpgrade } from '@/modules/appliance/composables/use-xoa-upgrade.composable.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const { openXoServerRestartModal, isRestartingXoServer } = useXoServerRestart()

const { isUpgrading, upgradeInProgressMessage } = useXoaUpgrade()
</script>
