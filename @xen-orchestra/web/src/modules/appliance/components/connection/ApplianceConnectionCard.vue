<template>
  <UiCard :has-error>
    <UiCardTitle>
      {{ t('appliance:connection-to-vates') }}
      <template v-if="ready && !hasError" #info>
        <ApplianceSetProxyButton v-if="proxy === undefined" />
        <ApplianceProxyActions v-else :proxy />
      </template>
    </UiCardTitle>

    <VtsStateHero v-if="hasError" format="card" size="medium" type="error">
      {{ t('error-no-data') }}
    </VtsStateHero>
    <VtsStateHero v-else-if="!ready" format="card" size="medium" type="busy" />
    <VtsTabularKeyValueList v-else>
      <VtsTabularKeyValueRow :label="t('proxy')" :value="proxyAddress" />
    </VtsTabularKeyValueList>
  </UiCard>
</template>

<script lang="ts" setup>
import ApplianceProxyActions from '@/modules/appliance/components/actions/ApplianceProxyActions.vue'
import ApplianceSetProxyButton from '@/modules/appliance/components/actions/set-proxy/ApplianceSetProxyButton.vue'
import type { XoaProxy } from '@/modules/appliance/types/xoa-proxy.type.ts'
import { formatProxyAddress } from '@/modules/appliance/utils/xoa-proxy-address.util.ts'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import VtsTabularKeyValueList from '@core/components/tabular-key-value-list/VtsTabularKeyValueList.vue'
import VtsTabularKeyValueRow from '@core/components/tabular-key-value-row/VtsTabularKeyValueRow.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { proxy } = defineProps<{
  proxy?: XoaProxy
  ready: boolean
  hasError?: boolean
}>()

const { t } = useI18n()

const proxyAddress = computed(() => {
  if (proxy === undefined) {
    return t('appliance:no-proxy')
  }

  return formatProxyAddress(proxy)
})
</script>
