<template>
  <UiPanelCard>
    <UiPanelCardTitle :label="t('status')" size="medium">
      <template #more-actions>
        <UiButton
          variant="tertiary"
          accent="brand"
          size="small"
          left-icon="action:reboot"
          :busy="isProxyHealthFetching"
          @click="reloadProxyHealth()"
        >
          {{ t('action:check-again') }}
        </UiButton>
      </template>
    </UiPanelCardTitle>
    <UiInfo :accent="health.accent">{{ health.label }}</UiInfo>
  </UiPanelCard>
</template>

<script lang="ts" setup>
import { useXoProxyStatus } from '@/modules/proxy/composables/use-xo-proxy-status.composable.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiPanelCard from '@core/components/ui/panel-card/UiPanelCard.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { useI18n } from 'vue-i18n'

const { proxy } = defineProps<{
  proxy: FrontXoProxy
}>()

const { t } = useI18n()

const { health, isProxyHealthFetching, reloadProxyHealth } = useXoProxyStatus(() => proxy)
</script>
