<template>
  <VtsActionButton
    :busy="isCheckingUpdates"
    :disabled="isUpgrading"
    :hint="upgradeInProgressMessage"
    accent="brand"
    icon="action:scan"
    variant="tertiary"
    @click="checkUpdates()"
  >
    {{ t('action:check-for-updates') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useXoaUpgrade } from '@/modules/appliance/composables/use-xoa-upgrade.composable.ts'
import { useXoaPackages } from '@/modules/appliance/remote-resources/use-xoa-packages.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const { checkUpdates, isCheckingUpdates } = useXoaPackages()

const { isUpgrading, upgradeInProgressMessage } = useXoaUpgrade()
</script>
