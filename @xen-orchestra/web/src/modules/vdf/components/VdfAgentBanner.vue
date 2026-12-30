<template>
  <VtsBanner v-if="visible.length" accent="warning" class="vdf-agent-banner">
    <div role="status" class="messages">
      <UiInfo v-for="alert in visible" :key="alert.id" accent="warning" wrap>
        {{ t('firewall:agent-alert:' + alert.state, { host: alert.host }) }}
        <UiLink size="medium" :to="{ name: '/pool/[id]/firewall/overview', params: { id: alert.poolId } }">
          {{ t('firewall:agent-alert:review') }}
        </UiLink>
      </UiInfo>
    </div>
    <template #addons>
      <UiButton variant="tertiary" size="small" accent="brand" @click="dismiss">{{ t('action:hide') }}</UiButton>
    </template>
  </VtsBanner>
</template>

<script lang="ts" setup>
import { useVdfInfo } from '@/modules/vdf/remote-resources/use-vdf-info.ts'
import VtsBanner from '@core/components/banner/VtsBanner.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const { info, hasVdfInfoError } = useVdfInfo()
const alerts = computed(() => info.value?.agentAlerts ?? [])
const dismissed = ref(new Set<string>())
const visible = computed(() =>
  hasVdfInfoError.value ? [] : alerts.value.filter(alert => !dismissed.value.has(alert.id))
)
function dismiss() {
  for (const alert of visible.value) dismissed.value.add(alert.id)
}
watch(alerts, active => {
  const ids = new Set(active.map(alert => alert.id))
  for (const id of dismissed.value) if (!ids.has(id)) dismissed.value.delete(id)
})
</script>

<style scoped lang="postcss">
.messages {
  min-width: 0;
  overflow-wrap: anywhere;
  max-height: 20vh;
  overflow-y: auto;
}
</style>
