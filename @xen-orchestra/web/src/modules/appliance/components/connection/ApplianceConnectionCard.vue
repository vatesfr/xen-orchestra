<template>
  <UiCard class="appliance-connection-card">
    <UiCardTitle>
      {{ t('appliance:connection-to-vates') }}
      <template #info>
        <ApplianceSetProxyButton v-if="proxy === undefined" />
        <ApplianceProxyActions v-else :proxy />
      </template>
    </UiCardTitle>

    <VtsTabularKeyValueList>
      <VtsTabularKeyValueRow :label="t('proxy')" :value="proxyAddress" />
      <VtsTabularKeyValueRow v-if="serversState !== undefined" :label="t('appliance:vates-servers')">
        <template #value>
          <UiInfo :accent="serversState.accent">{{ serversState.label }}</UiInfo>
        </template>
      </VtsTabularKeyValueRow>
    </VtsTabularKeyValueList>

    <p v-if="reachable === false && proxy === undefined" class="hint typo-body-regular-small">
      <template v-if="lastReachedAt !== undefined">
        {{ t('appliance:last-reached', { date: formatDateTime(lastReachedAt) }) }}
      </template>
      {{ t('appliance:set-proxy-hint') }}
    </p>
  </UiCard>
</template>

<script lang="ts" setup>
import ApplianceProxyActions from '@/modules/appliance/components/actions/ApplianceProxyActions.vue'
import ApplianceSetProxyButton from '@/modules/appliance/components/actions/set-proxy/ApplianceSetProxyButton.vue'
import type { XoaProxy } from '@/modules/appliance/types/xoa-proxy.type.ts'
import { formatProxyAddress } from '@/modules/appliance/utils/xoa-proxy-address.util.ts'
import VtsTabularKeyValueList from '@core/components/tabular-key-value-list/VtsTabularKeyValueList.vue'
import VtsTabularKeyValueRow from '@core/components/tabular-key-value-row/VtsTabularKeyValueRow.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import UiInfo, { type InfoAccent } from '@core/components/ui/info/UiInfo.vue'
import { formatDateTime } from '@core/utils/time.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { proxy, reachable = undefined } = defineProps<{
  proxy?: XoaProxy
  reachable?: boolean
  lastReachedAt?: number
}>()

const { t } = useI18n()

const proxyAddress = computed(() => {
  if (proxy === undefined) {
    return t('appliance:no-proxy')
  }

  return formatProxyAddress(proxy)
})

const serversState = computed<{ label: string; accent: InfoAccent } | undefined>(() => {
  if (reachable === undefined) {
    return undefined
  }

  if (!reachable) {
    return { label: t('appliance:unreachable'), accent: 'danger' }
  }

  if (proxy === undefined) {
    return { label: t('appliance:reachable'), accent: 'success' }
  }

  return { label: t('appliance:reachable-through-proxy'), accent: 'success' }
})
</script>

<style lang="postcss" scoped>
.appliance-connection-card {
  .hint {
    color: var(--color-neutral-txt-secondary);
  }
}
</style>
