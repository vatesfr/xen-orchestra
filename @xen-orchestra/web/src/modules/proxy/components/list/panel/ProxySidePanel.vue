<template>
  <VtsSidePanel :has-selection="!!proxy" @close="emit('close')">
    <template v-if="proxy" #actions>
      <ProxyMainActions :proxy />
    </template>
    <template v-if="proxy" #more-actions>
      <ProxyMoreActions :proxy />
    </template>
    <template v-if="proxy" #default>
      <ProxyInfosCard :key="proxy.id" :proxy />
      <ProxyStatusCard :key="`status-${proxy.id}`" :proxy />
      <ProxyUpdatesCard :key="`updates-${proxy.id}`" :proxy />
      <ProxyUsedByCard :proxy />
    </template>
  </VtsSidePanel>
</template>

<script lang="ts" setup>
import ProxyMainActions from '@/modules/proxy/components/actions/ProxyMainActions.vue'
import ProxyMoreActions from '@/modules/proxy/components/actions/ProxyMoreActions.vue'
import ProxyInfosCard from '@/modules/proxy/components/list/panel/cards/ProxyInfosCard.vue'
import ProxyStatusCard from '@/modules/proxy/components/list/panel/cards/ProxyStatusCard.vue'
import ProxyUpdatesCard from '@/modules/proxy/components/list/panel/cards/ProxyUpdatesCard.vue'
import ProxyUsedByCard from '@/modules/proxy/components/list/panel/cards/ProxyUsedByCard.vue'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import VtsSidePanel from '@core/components/panel/VtsSidePanel.vue'

const { proxy } = defineProps<{
  proxy?: FrontXoProxy
}>()

const emit = defineEmits<{
  close: []
}>()
</script>
