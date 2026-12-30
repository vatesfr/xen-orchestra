<template>
  <VtsBanner v-if="isUpgradingPackages" accent="info">
    <UiInfo accent="info">{{ t('os-updates:upgrade-in-progress-banner') }}</UiInfo>
  </VtsBanner>
</template>

<script lang="ts" setup>
import { useXoLastPackageUpgrade } from '@/modules/xoa/composables/use-xo-last-package-upgrade.composable.ts'
import VtsBanner from '@core/components/banner/VtsBanner.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const { isUpgradingPackages } = useXoLastPackageUpgrade()
</script>
