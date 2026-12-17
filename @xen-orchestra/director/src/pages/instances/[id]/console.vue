<template>
  <UiLink size="small" to="/instances" icon="fa:angle-left">{{ t('dir:instances') }}</UiLink>
  <UiTitle>
    {{ instance?.name ?? route.params.id }}
    <template #action>
      <UiTag v-if="instance" :accent="instance.state === 'running' ? 'success' : 'neutral'" variant="secondary">
        {{ t(instance.state === 'running' ? 'dir:running' : 'dir:stopped') }}
      </UiTag>
    </template>
  </UiTitle>

  <UiInfo accent="locked" wrap>{{ t('dir:console-token-notice', { project: tenant.currentProject.name }) }}</UiInfo>

  <VtsStateHero v-if="instance === undefined" format="page" type="not-found" size="medium" />
  <VtsStateHero v-else-if="instance.state !== 'running'" format="page" type="offline" size="large" class="state-hero">
    <span>{{ t('console-offline') }}</span>
    <span class="title typo-h1">{{ t('vm-not-running') }}</span>
    <div class="description typo-body-bold">
      <span>{{ t('console-unavailable-reason', { type: 'virtual machine' }) }}</span>
      <span>{{ t('start-console', { type: 'VM' }) }}</span>
    </div>
  </VtsStateHero>
  <UiCard v-else class="console-card">
    <VtsLayoutConsole>
      <VtsRemoteConsole ref="console-element" :url :is-console-available="true" @clipboard="clipboardText = $event" />
      <template #actions>
        <VtsActionsConsole :send-ctrl-alt-del="sendCtrlAltDel" />
        <VtsDivider type="stretch" />
        <VtsClipboardConsole
          v-model="clipboardText"
          :is-console-connected="isConsoleConnected"
          :send-to-console="sendToConsole"
        />
      </template>
    </VtsLayoutConsole>
  </UiCard>
</template>

<script lang="ts" setup>
import { useTenantStore } from '@/stores/tenant.store.ts'
import VtsActionsConsole from '@core/components/console/VtsActionsConsole.vue'
import VtsClipboardConsole from '@core/components/console/VtsClipboardConsole.vue'
import VtsLayoutConsole from '@core/components/console/VtsLayoutConsole.vue'
import VtsRemoteConsole from '@core/components/console/VtsRemoteConsole.vue'
import VtsDivider from '@core/components/divider/VtsDivider.vue'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiTag from '@core/components/ui/tag/UiTag.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { useRemoteConsole } from '@core/composables/remote-console.composable.ts'
import { computed, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

const { t } = useI18n()
const route = useRoute('/instances/[id]/console')
const tenant = useTenantStore()

const instance = computed(() => tenant.projectInstances.find(i => i.id === route.params.id))

// Same endpoint as XO 6: the browser's own XO session authenticates the websocket, XO checks the `console` privilege
// on the VM, so a tenant can only reach the consoles its project roles allow (design document §4.8)
const url = computed(() => new URL(`/api/consoles/${route.params.id}`, window.location.origin.replace(/^http/, 'ws')))

const { clipboardText, isConsoleConnected, sendCtrlAltDel, sendToConsole } = useRemoteConsole(
  useTemplateRef('console-element')
)
</script>

<style lang="postcss" scoped>
.state-hero {
  padding: 0.8rem;

  .title {
    color: var(--color-neutral-txt-primary);
  }

  .description {
    display: flex;
    flex-direction: column;
    align-items: center;
    color: var(--color-neutral-txt-secondary);
  }
}

.console-card {
  min-height: 60rem;
}
</style>
