<template>
  <UiPanelCard>
    <UiPanelCardTitle :label="t('updates')" size="medium" />
    <div class="content">
      <UiTag :accent="updates.accent" variant="secondary">{{ updates.label }}</UiTag>
      <p v-if="updatesMessage" class="typo-body-regular-small">{{ updatesMessage }}</p>
    </div>
  </UiPanelCard>
</template>

<script lang="ts" setup>
import { useXoProxyStatus } from '@/modules/proxy/composables/use-xo-proxy-status.composable.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import UiPanelCard from '@core/components/ui/panel-card/UiPanelCard.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import UiTag from '@core/components/ui/tag/UiTag.vue'
import { useI18n } from 'vue-i18n'

const { proxy } = defineProps<{
  proxy: FrontXoProxy
}>()

const { t } = useI18n()

const { updates, updatesMessage } = useXoProxyStatus(() => proxy)
</script>

<style lang="postcss" scoped>
.content {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.8rem;
}
</style>
