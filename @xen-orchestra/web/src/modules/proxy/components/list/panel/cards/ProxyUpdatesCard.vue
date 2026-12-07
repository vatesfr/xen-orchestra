<template>
  <UiPanelCard>
    <UiPanelCardTitle :label="t('updates')" size="medium" />
    <div class="content">
      <p v-if="updatesState === 'unreachable'" class="typo-body-regular-small">
        {{ t('proxy-updates-unreachable') }}
      </p>
      <template v-else>
        <UiTag :accent="updates.accent" :icon="tagIcon" variant="secondary">{{ updates.label }}</UiTag>
        <template v-if="updatesState === 'upgrade-available'">
          <p v-if="proxy.version !== undefined" class="typo-body-regular-small">
            {{ t('proxy-runs-version', { version: proxy.version }) }}
          </p>
          <UiButton
            v-tooltip="upgradeAction.disabled && upgradeAction.hint ? upgradeAction.hint : false"
            variant="secondary"
            accent="brand"
            size="small"
            :left-icon="upgradeAction.icon"
            :disabled="upgradeAction.disabled"
            :busy="upgradeAction.busy"
            @click="upgradeAction.onClick()"
          >
            {{ upgradeAction.label }}
          </UiButton>
          <p class="typo-body-regular-small">{{ t('proxy-upgrade-restarts') }}</p>
        </template>
        <template v-else-if="updatesState === 'not-registered'">
          <p class="typo-body-regular-small">{{ t('proxy-not-registered-info') }}</p>
          <UiLink size="small" :href="registerHref">{{ t('register-in-xo-5') }}</UiLink>
        </template>
        <p v-else-if="updatesState === 'unknown' && updatesMessage" class="typo-body-regular-small">
          {{ updatesMessage }}
        </p>
      </template>
    </div>
  </UiPanelCard>
</template>

<script lang="ts" setup>
import { useXoProxyActions } from '@/modules/proxy/composables/use-xo-proxy-actions.composable.ts'
import { useXoProxyStatus } from '@/modules/proxy/composables/use-xo-proxy-status.composable.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { useXoRoutes } from '@/shared/remote-resources/use-xo-routes.ts'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiPanelCard from '@core/components/ui/panel-card/UiPanelCard.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import UiTag from '@core/components/ui/tag/UiTag.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { proxy } = defineProps<{
  proxy: FrontXoProxy
}>()

const { t } = useI18n()

const { updates, updatesState, updatesMessage } = useXoProxyStatus(() => proxy)

const { upgradeAction } = useXoProxyActions(() => proxy)

const { buildXo5Route } = useXoRoutes()

// registering a proxy isn't available in XO 6 yet
const registerHref = computed(() => buildXo5Route('/proxies'))

const tagIcon = computed(() => (updatesState.value === 'upgrade-available' ? upgradeAction.value.icon : undefined))
</script>

<style lang="postcss" scoped>
.content {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.8rem;
}
</style>
